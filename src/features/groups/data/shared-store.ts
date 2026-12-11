import type {
  SharedGroupError,
  SharedGroupGateway,
  SharedGroupSnapshot,
} from '@/data/shared';
import type { GroupId } from '@/domain';

export interface SharedGroupState {
  snapshot?: SharedGroupSnapshot;
  error?: SharedGroupError;
}

const EMPTY: SharedGroupState = {};

interface Entry {
  state: SharedGroupState;
  listeners: Set<() => void>;
  stop?: () => void;
}

/**
 * One live subscription per Shared group, shared by every screen that shows
 * it (Mis grupos, the group, its tabs) and dropped when the last one leaves.
 * Built for `useSyncExternalStore`.
 */
export class SharedGroupStore {
  private readonly entries = new Map<GroupId, Entry>();

  constructor(private readonly gateway: () => Promise<SharedGroupGateway>) {}

  getState(groupId: GroupId): SharedGroupState {
    return this.entries.get(groupId)?.state ?? EMPTY;
  }

  watch(groupId: GroupId, listener: () => void): () => void {
    let entry = this.entries.get(groupId);
    if (!entry) {
      const created: Entry = { state: EMPTY, listeners: new Set() };
      entry = created;
      this.entries.set(groupId, created);
      const set = (state: SharedGroupState) => {
        created.state = state;
        for (const l of [...created.listeners]) l();
      };
      let stopped = false;
      created.stop = () => {
        stopped = true;
      };
      void this.gateway().then(
        (gateway) => {
          if (stopped) return;
          created.stop = gateway.subscribe(
            groupId,
            (snapshot) => set({ snapshot }),
            (error) => set({ ...created.state, error })
          );
        },
        (error: unknown) => set({ error: error as SharedGroupError })
      );
    }
    entry.listeners.add(listener);
    return () => {
      const current = this.entries.get(groupId);
      if (!current) return;
      current.listeners.delete(listener);
      if (current.listeners.size === 0) {
        current.stop?.();
        this.entries.delete(groupId);
      }
    };
  }
}
