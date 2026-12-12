import type {
  OfflineEntity,
  SharedGroupError,
  SharedGroupGateway,
  SharedGroupSnapshot,
} from '@/data/shared';
import type { GroupId } from '@/domain';
import { track } from '@/lib/analytics';

/** Why the server cannot be reached right now (spec, "Sin conexión"). */
export type SharedOutage = 'offline' | 'quota';

export interface SharedGroupState {
  snapshot?: SharedGroupSnapshot;
  error?: SharedGroupError;
  /**
   * Set when the connection looks down: the data comes from the cache (right
   * away after a server snapshot, or after `CACHE_TIMEOUT_MS` on the first
   * load), or a write failed with `unavailable` / `resource-exhausted`.
   * Cleared by the next snapshot from the server.
   */
  outage?: SharedOutage;
  /** Ids added offline that the server has not confirmed (Pending expenses). */
  pending: readonly string[];
  /** Ids this phone added offline in this session, confirmed or not. */
  addedOffline: readonly string[];
  /** Offline adds the server refused: they never reached the group. */
  failed: readonly OfflineEntity[];
}

/** How long the first load may come only from the cache before it counts as offline. */
export const CACHE_TIMEOUT_MS = 4000;

export const EMPTY_SHARED_STATE: SharedGroupState = {
  pending: [],
  addedOffline: [],
  failed: [],
};

interface Entry {
  state: SharedGroupState;
  listeners: Set<() => void>;
  stop?: () => void;
  sawServer: boolean;
  cacheTimer?: ReturnType<typeof setTimeout>;
}

function entityId(entity: OfflineEntity): string {
  return entity.kind === 'expense' ? entity.expense.id : entity.payment.id;
}

/**
 * One live subscription per Shared group, shared by every screen that shows
 * it (Mis grupos, the group, its tabs) and dropped when the last one leaves.
 * Also keeps what only this phone knows: whether it looks offline and its
 * Pending expenses. Built for `useSyncExternalStore`.
 */
export class SharedGroupStore {
  private readonly entries = new Map<GroupId, Entry>();

  constructor(private readonly gateway: () => Promise<SharedGroupGateway>) {}

  getState(groupId: GroupId): SharedGroupState {
    return this.entries.get(groupId)?.state ?? EMPTY_SHARED_STATE;
  }

  private update(
    groupId: GroupId,
    change: (state: SharedGroupState) => SharedGroupState
  ): void {
    const entry = this.entries.get(groupId);
    if (!entry) return;
    entry.state = change(entry.state);
    for (const l of [...entry.listeners]) l();
  }

  /** A write found no connection (`quota`: `resource-exhausted`). */
  reportOutage(groupId: GroupId, outage: SharedOutage): void {
    this.update(groupId, (s) => ({ ...s, outage }));
  }

  /**
   * Follows an offline add until the server confirms (the clock goes away)
   * or refuses it (it moves to `failed`).
   */
  trackOffline(
    groupId: GroupId,
    entity: OfflineEntity,
    write: Promise<void>
  ): void {
    const id = entityId(entity);
    this.update(groupId, (s) => ({
      ...s,
      pending: [...s.pending, id],
      addedOffline: [...s.addedOffline, id],
    }));
    const settle = (failed: boolean) =>
      this.update(groupId, (s) => ({
        ...s,
        pending: s.pending.filter((p) => p !== id),
        failed: failed ? [...s.failed, entity] : s.failed,
      }));
    write.then(
      () => {
        track('pending_expense_synced');
        settle(false);
      },
      () => settle(true)
    );
  }

  /** Stops warning about an offline add (Descartar, or saved again). */
  forget(groupId: GroupId, id: string): void {
    this.update(groupId, (s) => ({
      ...s,
      addedOffline: s.addedOffline.filter((a) => a !== id),
      failed: s.failed.filter((f) => entityId(f) !== id),
    }));
  }

  watch(groupId: GroupId, listener: () => void): () => void {
    let entry = this.entries.get(groupId);
    if (!entry) {
      const created: Entry = {
        state: EMPTY_SHARED_STATE,
        listeners: new Set(),
        sawServer: false,
      };
      entry = created;
      this.entries.set(groupId, created);
      const set = (change: (state: SharedGroupState) => SharedGroupState) => {
        created.state = change(created.state);
        for (const l of [...created.listeners]) l();
      };
      const onSnapshot = (snapshot: SharedGroupSnapshot) => {
        if (!snapshot.fromCache) {
          created.sawServer = true;
          clearTimeout(created.cacheTimer);
          created.cacheTimer = undefined;
          set((s) => ({ ...s, snapshot, error: undefined, outage: undefined }));
          return;
        }
        if (created.sawServer) {
          set((s) => ({ ...s, snapshot, outage: s.outage ?? 'offline' }));
          return;
        }
        set((s) => ({ ...s, snapshot }));
        created.cacheTimer ??= setTimeout(() => {
          created.cacheTimer = undefined;
          if (!created.sawServer) {
            set((s) => ({ ...s, outage: s.outage ?? 'offline' }));
          }
        }, CACHE_TIMEOUT_MS);
      };
      let stopped = false;
      created.stop = () => {
        stopped = true;
      };
      void this.gateway().then(
        (gateway) => {
          if (stopped) return;
          created.stop = gateway.subscribe(groupId, onSnapshot, (error) =>
            set((s) => ({ ...s, error }))
          );
        },
        (error: unknown) =>
          set((s) => ({ ...s, error: error as SharedGroupError }))
      );
    }
    entry.listeners.add(listener);
    return () => {
      const current = this.entries.get(groupId);
      if (!current) return;
      current.listeners.delete(listener);
      if (current.listeners.size === 0) {
        current.stop?.();
        clearTimeout(current.cacheTimer);
        this.entries.delete(groupId);
      }
    };
  }
}
