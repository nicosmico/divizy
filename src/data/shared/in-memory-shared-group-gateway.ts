import { nanoid } from 'nanoid';

import {
  applySharedDocPatches,
  canonicalOrder,
  diffGroup,
  fromSharedDoc,
  toSharedDoc,
  type Group,
  type GroupId,
  type SharedGroupDoc,
} from '@/domain';
import {
  LINK_CODE_LENGTH,
  SharedGroupError,
  type ChangesPage,
  type NewSharedChange,
  type OfflineEntity,
  type SharedChange,
  type SharedGroupGateway,
  type SharedGroupLinks,
  type SharedGroupRef,
  type SharedGroupSnapshot,
  type SharedRole,
  type TransactOptions,
  type TransactResult,
} from './shared-group-gateway';

interface StoredGroup {
  doc: SharedGroupDoc;
  links: SharedGroupLinks;
  members: Map<string, { code: string; role: SharedRole }>;
  changes: SharedChange[];
  /** Which phones renewed `expireAt`, in order (for tests). */
  renewals: string[];
}

type Listener = () => void;

/**
 * The "server" several in-memory phones share. It enforces the same access
 * rules as `firestore.rules`, so component tests see the same refusals.
 */
export class InMemorySharedBackend {
  readonly invites = new Map<string, { groupId: GroupId; role: SharedRole }>();
  readonly groups = new Map<GroupId, StoredGroup>();
  private readonly listeners = new Set<Listener>();

  /** A new phone (anonymous identity) on this backend. */
  phone(uid: string = nanoid()): InMemorySharedGroupGateway {
    return new InMemorySharedGroupGateway(this, uid);
  }

  /** @internal */
  listen(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** @internal */
  notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * One phone on an `InMemorySharedBackend`. `setOnline(false)` simulates no
 * connection: `addOffline` queues (Pending expenses, visible to this phone
 * only) and everything else fails with `unavailable`.
 */
export class InMemorySharedGroupGateway implements SharedGroupGateway {
  private online = true;
  private pending: {
    groupId: GroupId;
    entity: OfflineEntity;
    change?: NewSharedChange;
    settle: { resolve: () => void; reject: (error: unknown) => void };
  }[] = [];
  private readonly localListeners = new Set<Listener>();

  constructor(
    private readonly backend: InMemorySharedBackend,
    readonly uid: string
  ) {}

  setOnline(online: boolean): void {
    this.online = online;
    if (!online) {
      // Subscribers now get this phone's cache (`fromCache: true`).
      for (const emit of [...this.localListeners]) emit();
      return;
    }
    const queued = this.pending;
    this.pending = [];
    for (const { groupId, entity, change, settle } of queued) {
      try {
        this.writeEntity(groupId, entity, change);
        settle.resolve();
      } catch (error) {
        settle.reject(error);
      }
    }
    this.backend.notify();
  }

  async create(
    group: Group,
    history: NewSharedChange[] = []
  ): Promise<{ ref: SharedGroupRef; links: SharedGroupLinks }> {
    this.requireOnline();
    const groupId = group.id;
    if (this.backend.groups.has(groupId)) {
      throw new SharedGroupError('permission-denied', 'Group already exists');
    }
    const links = { editCode: newCode(), viewCode: newCode() };
    this.backend.groups.set(groupId, {
      doc: clone(toSharedDoc({ ...group, id: groupId })),
      links,
      members: new Map([[this.uid, { code: links.editCode, role: 'edit' }]]),
      changes: history.map((c) => ({ id: nanoid(), ...clone(c) })),
      renewals: [],
    });
    this.backend.invites.set(links.editCode, { groupId, role: 'edit' });
    this.backend.invites.set(links.viewCode, { groupId, role: 'view' });
    this.backend.notify();
    return {
      ref: { groupId, code: links.editCode, role: 'edit' },
      links: { ...links },
    };
  }

  async join(code: string): Promise<SharedGroupRef> {
    this.requireOnline();
    const invite = this.backend.invites.get(code);
    if (!invite) throw new SharedGroupError('not-found', 'Unknown link code');
    const stored = this.stored(invite.groupId);
    const current = stored.members.get(this.uid);
    if (current?.role === 'edit' || current?.role === invite.role) {
      return {
        groupId: invite.groupId,
        code: current.code,
        role: current.role,
      };
    }
    stored.members.set(this.uid, { code, role: invite.role });
    this.backend.notify();
    return { groupId: invite.groupId, code, role: invite.role };
  }

  subscribe(
    groupId: GroupId,
    onSnapshot: (snapshot: SharedGroupSnapshot) => void,
    onError: (error: SharedGroupError) => void
  ): () => void {
    let lastServer: SharedGroupDoc | undefined;
    let stopped = false;
    const emit = () => {
      if (stopped) return;
      if (this.online) {
        const stored = this.backend.groups.get(groupId);
        if (!stored) {
          stopped = true;
          onError(new SharedGroupError('not-found'));
          return;
        }
        if (!stored.members.has(this.uid)) {
          stopped = true;
          onError(new SharedGroupError('permission-denied'));
          return;
        }
        lastServer = clone(stored.doc);
      }
      if (!lastServer) return;
      let doc = lastServer;
      const mine = this.pending.filter((p) => p.groupId === groupId);
      for (const { entity } of mine) doc = withEntity(doc, entity);
      onSnapshot({
        group: fromSharedDoc(groupId, doc),
        fromCache: !this.online,
        hasPendingWrites: mine.length > 0,
      });
    };
    const offBackend = this.backend.listen(emit);
    this.localListeners.add(emit);
    queueMicrotask(emit);
    return () => {
      stopped = true;
      offBackend();
      this.localListeners.delete(emit);
    };
  }

  async transact(
    groupId: GroupId,
    op: (current: Group) => Group,
    options: TransactOptions = {}
  ): Promise<TransactResult> {
    this.requireOnline();
    const stored = this.requireEditor(groupId);
    const current = fromSharedDoc(groupId, stored.doc);
    if (options.guard && !options.guard(current)) {
      return { ok: false, reason: 'conflict', current };
    }
    const next = op(clone(current));
    stored.doc = applySharedDocPatches(stored.doc, diffGroup(current, next));
    const change =
      typeof options.change === 'function'
        ? options.change(current, next)
        : options.change;
    if (change) stored.changes.push({ id: nanoid(), ...clone(change) });
    this.backend.notify();
    return { ok: true, group: canonicalOrder({ ...next, id: groupId }) };
  }

  addOffline(
    groupId: GroupId,
    entity: OfflineEntity,
    change?: NewSharedChange
  ): Promise<void> {
    if (this.online) {
      try {
        this.writeEntity(groupId, entity, change);
        this.backend.notify();
        return Promise.resolve();
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return new Promise((resolve, reject) => {
      this.pending.push({
        groupId,
        entity: clone(entity),
        change: change && clone(change),
        settle: { resolve, reject },
      });
      for (const listener of [...this.localListeners]) listener();
    });
  }

  async getLinks(groupId: GroupId): Promise<SharedGroupLinks> {
    this.requireOnline();
    return { ...this.requireEditor(groupId).links };
  }

  async rotateLink(
    groupId: GroupId,
    role: SharedRole,
    change?: NewSharedChange
  ): Promise<SharedGroupLinks> {
    this.requireOnline();
    const stored = this.requireEditor(groupId);
    const key = role === 'edit' ? 'editCode' : 'viewCode';
    this.backend.invites.delete(stored.links[key]);
    const code = newCode();
    this.backend.invites.set(code, { groupId, role });
    stored.links = { ...stored.links, [key]: code };
    if (change) stored.changes.push({ id: nanoid(), ...clone(change) });
    this.backend.notify();
    return { ...stored.links };
  }

  async renew(groupId: GroupId): Promise<void> {
    this.requireOnline();
    const stored = this.stored(groupId);
    if (!stored.members.has(this.uid)) {
      throw new SharedGroupError('permission-denied');
    }
    stored.renewals.push(this.uid);
  }

  async leave(groupId: GroupId): Promise<void> {
    this.requireOnline();
    this.backend.groups.get(groupId)?.members.delete(this.uid);
    this.backend.notify();
  }

  async listChanges(
    groupId: GroupId,
    page: ChangesPage = {}
  ): Promise<SharedChange[]> {
    this.requireOnline();
    const stored = this.stored(groupId);
    if (!stored.members.has(this.uid)) {
      throw new SharedGroupError('permission-denied');
    }
    const newestFirst = clone(stored.changes)
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .filter((c) => page.before === undefined || c.at < page.before);
    return page.limit === undefined
      ? newestFirst
      : newestFirst.slice(0, page.limit);
  }

  private writeEntity(
    groupId: GroupId,
    entity: OfflineEntity,
    change?: NewSharedChange
  ): void {
    const stored = this.requireEditor(groupId);
    stored.doc = withEntity(stored.doc, entity);
    if (change) stored.changes.push({ id: nanoid(), ...clone(change) });
  }

  private requireOnline(): void {
    if (!this.online) throw new SharedGroupError('unavailable');
  }

  private stored(groupId: GroupId): StoredGroup {
    const stored = this.backend.groups.get(groupId);
    if (!stored) throw new SharedGroupError('not-found');
    return stored;
  }

  private requireEditor(groupId: GroupId): StoredGroup {
    const stored = this.stored(groupId);
    if (stored.members.get(this.uid)?.role !== 'edit') {
      throw new SharedGroupError('permission-denied');
    }
    return stored;
  }
}

function withEntity(
  doc: SharedGroupDoc,
  entity: OfflineEntity
): SharedGroupDoc {
  return entity.kind === 'expense'
    ? {
        ...doc,
        expenses: {
          ...doc.expenses,
          [entity.expense.id]: clone(entity.expense),
        },
      }
    : {
        ...doc,
        payments: {
          ...doc.payments,
          [entity.payment.id]: clone(entity.payment),
        },
      };
}

function newCode(): string {
  return nanoid(LINK_CODE_LENGTH);
}
