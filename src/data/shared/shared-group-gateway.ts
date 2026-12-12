import type { Expense, Group, GroupId, Payment } from '@/domain';

/** What a link lets you do (ADR 0015). */
export type SharedRole = 'edit' | 'view';

/** The codes of a Shared group's two links (16 base64url characters each). */
export interface SharedGroupLinks {
  editCode: string;
  viewCode: string;
}

/** What this phone remembers about a Shared group it entered. */
export interface SharedGroupRef {
  groupId: GroupId;
  code: string;
  role: SharedRole;
}

/** One entry of the History of changes (append only). */
export interface SharedChange {
  id: string;
  /** ISO time. */
  at: string;
  /** The Viewer this phone had chosen, if any. */
  viewerMemberId: string | null;
  kind: string;
  summary: string;
}

export type NewSharedChange = Omit<SharedChange, 'id'>;

/** A Shared group as a subscriber sees it. */
export interface SharedGroupSnapshot {
  group: Group;
  /** The data comes from this phone's cache (no connection yet). */
  fromCache: boolean;
  /** This phone has writes the server has not confirmed (Pending expenses). */
  hasPendingWrites: boolean;
}

export type SharedGroupErrorCode =
  /** The code, group or member doc does not exist. */
  | 'not-found'
  /** The rules refused it: not a member, or a viewer trying to edit. */
  | 'permission-denied'
  /** No connection: act as offline. */
  | 'unavailable'
  /** The free quota is exhausted: act as offline, with its own notice. */
  | 'resource-exhausted';

export class SharedGroupError extends Error {
  readonly code: SharedGroupErrorCode;

  constructor(code: SharedGroupErrorCode, message: string = code) {
    super(message);
    this.name = 'SharedGroupError';
    this.code = code;
  }
}

export type TransactResult =
  | { ok: true; group: Group }
  /** The guard refused the current version (e.g. someone else edited it first). Nothing was written. */
  | { ok: false; reason: 'conflict'; current: Group };

export interface TransactOptions {
  /**
   * Checked against the version read inside the transaction; `false` aborts
   * without writing. Used to detect that an expense changed since its form
   * was opened (its `revision`).
   */
  guard?: (current: Group) => boolean;
  /**
   * Appended to the History of changes in the same write. A function gets the
   * version read and the result of `op`, so the line can describe what really
   * changed; `null` records nothing.
   */
  change?:
    NewSharedChange | ((current: Group, next: Group) => NewSharedChange | null);
}

export interface ChangesPage {
  limit?: number;
  before?: string;
}

/** The History of changes shows this many at a time. */
export const CHANGES_PAGE_SIZE = 50;

/** An expense or payment added without a connection (Pending expense). */
export type OfflineEntity =
  { kind: 'expense'; expense: Expense } | { kind: 'payment'; payment: Payment };

/**
 * Remote data port of Shared groups (ADR 0015). Each instance acts as one
 * phone: one anonymous identity. Implementations: Firestore (production, its
 * own chunk) and in memory (component tests). Both pass the same contract
 * suite (`shared-group-gateway.contract.ts`).
 */
export interface SharedGroupGateway {
  /**
   * Uploads a local group as a new Shared group with the same id; this phone
   * enters with edit. `history` (what was done while it was local) goes to
   * the History of changes right after.
   */
  create(
    group: Group,
    history?: NewSharedChange[]
  ): Promise<{ ref: SharedGroupRef; links: SharedGroupLinks }>;

  /** Enters with a link's code. Idempotent; a viewer that opens the edit link becomes an editor. */
  join(code: string): Promise<SharedGroupRef>;

  /**
   * Follows the group in real time. `onError` gets `permission-denied` when
   * this phone is not a member and `not-found` when the group was deleted.
   * Returns the function that stops listening.
   */
  subscribe(
    groupId: GroupId,
    onSnapshot: (snapshot: SharedGroupSnapshot) => void,
    onError: (error: SharedGroupError) => void
  ): () => void;

  /**
   * Applies a domain operation to the latest version, atomically, writing only
   * what changed (`diffGroup`). Needs a connection and edit access.
   */
  transact(
    groupId: GroupId,
    op: (current: Group) => Group,
    options?: TransactOptions
  ): Promise<TransactResult>;

  /**
   * Adds one expense or payment by id, without reading first, so it works
   * offline and two phones adding at once never overwrite each other. The
   * promise settles when the server confirms; the UI does not wait for it.
   */
  addOffline(
    groupId: GroupId,
    entity: OfflineEntity,
    change?: NewSharedChange
  ): Promise<void>;

  /** The codes of both links. Edit access only. */
  getLinks(groupId: GroupId): Promise<SharedGroupLinks>;

  /** Replaces a link's code. The old one stops letting anyone in; members already in stay. */
  rotateLink(
    groupId: GroupId,
    role: SharedRole,
    change?: NewSharedChange
  ): Promise<SharedGroupLinks>;

  /**
   * Pushes the deletion date (`expireAt`) of the group and of this phone's
   * member doc to 12 months from now. Any member may; the app does it at
   * most once a day per phone, when the group is opened.
   */
  renew(groupId: GroupId): Promise<void>;

  /** Deletes this phone's member doc. The group and the other members stay. */
  leave(groupId: GroupId): Promise<void>;

  /**
   * The History of changes, newest first: `limit` entries (all by default)
   * older than `before` (an ISO time, the `at` of the last one shown).
   */
  listChanges(groupId: GroupId, page?: ChangesPage): Promise<SharedChange[]>;
}

/** Length of a link code: 16 base64url characters (96 bits). */
export const LINK_CODE_LENGTH = 16;

/** Shared groups are deleted when nobody opens them for this long (#46). */
export const SHARED_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
