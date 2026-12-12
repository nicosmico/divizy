import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from 'firebase/app-check';
import { getAuth, signInAnonymously, type Auth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  getDoc,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import { nanoid } from 'nanoid';

import {
  canonicalOrder,
  diffGroup,
  fromSharedDoc,
  toSharedDoc,
  type Group,
  type GroupId,
  type SharedDocPatch,
  type SharedGroupDoc,
} from '@/domain';
import { firebaseConfig, recaptchaSiteKey } from '@/lib/firebase-config';
import { shouldUseAppCheck } from './app-check';
import {
  LINK_CODE_LENGTH,
  SHARED_RETENTION_MS,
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

/** Timestamps of the document are Firestore timestamps; the domain uses ISO text. */
const TIME_FIELDS = ['createdAt', 'updatedAt'] as const;

/** Changes per batch when uploading a local group's history. */
const HISTORY_BATCH_SIZE = 450;

function toTimestamp(iso: string): Timestamp {
  return Timestamp.fromDate(new Date(iso));
}

function toIso(value: unknown): string {
  return value instanceof Timestamp
    ? value.toDate().toISOString()
    : String(value);
}

function expireAt(now = Date.now()): Timestamp {
  return Timestamp.fromMillis(now + SHARED_RETENTION_MS);
}

function encodeGroup(group: Group): DocumentData {
  const shared = toSharedDoc(group);
  return {
    ...shared,
    createdAt: toTimestamp(shared.createdAt),
    updatedAt: toTimestamp(shared.updatedAt),
    expireAt: expireAt(),
  };
}

function decodeGroup(groupId: GroupId, data: DocumentData): Group {
  const rest: DocumentData = { ...data };
  delete rest.expireAt;
  const doc = {
    ...rest,
    createdAt: toIso(rest.createdAt),
    updatedAt: toIso(rest.updatedAt),
    expenses: rest.expenses ?? {},
    payments: rest.payments ?? {},
  } as SharedGroupDoc;
  return fromSharedDoc(groupId, doc);
}

/** `updateDoc` / `transaction.update` arguments for a list of patches. */
function patchArgs(patches: readonly SharedDocPatch[]): unknown[] {
  const args: unknown[] = [];
  for (const patch of patches) {
    const path = new FieldPath(...patch.path);
    if (patch.op === 'delete') {
      args.push(path, deleteField());
    } else if (
      patch.path.length === 1 &&
      (TIME_FIELDS as readonly string[]).includes(patch.path[0])
    ) {
      args.push(path, toTimestamp(String(patch.value)));
    } else {
      args.push(path, patch.value);
    }
  }
  return args;
}

function toSharedError(error: unknown): unknown {
  if (error instanceof SharedGroupError) return error;
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'permission-denied':
      return new SharedGroupError('permission-denied', String(error));
    case 'not-found':
      return new SharedGroupError('not-found', String(error));
    case 'resource-exhausted':
      return new SharedGroupError('resource-exhausted', String(error));
    case 'unavailable':
    case 'deadline-exceeded':
    case 'failed-precondition':
      return new SharedGroupError('unavailable', String(error));
    default:
      return error;
  }
}

async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toSharedError(error);
  }
}

function newCode(): string {
  return nanoid(LINK_CODE_LENGTH);
}

export interface FirestoreSharedGroupGatewayOptions {
  firestore: Firestore;
  auth: Auth;
}

/**
 * `SharedGroupGateway` on Cloud Firestore with anonymous Auth (ADR 0015). The
 * rules in `firestore.rules` decide every access; this class only shapes the
 * writes they expect (one batch to create, field updates by id, transactions
 * to edit).
 */
export class FirestoreSharedGroupGateway implements SharedGroupGateway {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private signingIn: Promise<string> | undefined;

  constructor(options: FirestoreSharedGroupGatewayOptions) {
    this.db = options.firestore;
    this.auth = options.auth;
  }

  /** This phone's anonymous uid; signs in the first time. */
  uid(): Promise<string> {
    this.signingIn ??= (async () => {
      await this.auth.authStateReady();
      const user =
        this.auth.currentUser ?? (await signInAnonymously(this.auth)).user;
      return user.uid;
    })().catch((error: unknown) => {
      this.signingIn = undefined;
      throw toSharedError(error);
    });
    return this.signingIn;
  }

  create(
    group: Group,
    history: NewSharedChange[] = []
  ): Promise<{ ref: SharedGroupRef; links: SharedGroupLinks }> {
    return mapped(async () => {
      const uid = await this.uid();
      const groupId = group.id;
      const links = { editCode: newCode(), viewCode: newCode() };
      const now = Timestamp.now();
      const expires = expireAt();
      const batch = writeBatch(this.db);
      batch.set(
        doc(this.db, 'groups', groupId),
        encodeGroup({ ...group, id: groupId })
      );
      batch.set(doc(this.db, 'groups', groupId, 'members', uid), {
        code: links.editCode,
        role: 'edit',
        createdAt: now,
        expireAt: expires,
      });
      for (const [code, role] of [
        [links.editCode, 'edit'],
        [links.viewCode, 'view'],
      ] as const) {
        batch.set(doc(this.db, 'invites', code), {
          groupId,
          role,
          createdAt: now,
          expireAt: expires,
        });
      }
      batch.set(doc(this.db, 'groups', groupId, 'private', 'links'), links);
      await batch.commit();
      // The rules check edit access before the write, so the history goes
      // once the member doc exists. A batch holds up to 500 writes.
      for (let i = 0; i < history.length; i += HISTORY_BATCH_SIZE) {
        const historyBatch = writeBatch(this.db);
        for (const change of history.slice(i, i + HISTORY_BATCH_SIZE)) {
          historyBatch.set(
            doc(collection(this.db, 'groups', groupId, 'changes')),
            { ...change, at: toTimestamp(change.at), expireAt: expires }
          );
        }
        await historyBatch.commit();
      }
      return { ref: { groupId, code: links.editCode, role: 'edit' }, links };
    });
  }

  join(code: string): Promise<SharedGroupRef> {
    return mapped(async () => {
      const uid = await this.uid();
      const invite = await getDoc(doc(this.db, 'invites', code));
      if (!invite.exists()) {
        throw new SharedGroupError('not-found', 'Unknown link code');
      }
      const { groupId, role } = invite.data() as {
        groupId: GroupId;
        role: SharedRole;
      };
      const memberRef = doc(this.db, 'groups', groupId, 'members', uid);
      const current = await getDoc(memberRef);
      if (current.exists()) {
        const mine = current.data() as { code: string; role: SharedRole };
        if (mine.role === 'edit' || mine.role === role) {
          return { groupId, code: mine.code, role: mine.role };
        }
        // A role never changes: going from view to edit means entering again.
        await deleteDoc(memberRef);
      }
      await setDoc(memberRef, {
        code,
        role,
        createdAt: Timestamp.now(),
        expireAt: expireAt(),
      });
      return { groupId, code, role };
    });
  }

  subscribe(
    groupId: GroupId,
    onNext: (snapshot: SharedGroupSnapshot) => void,
    onError: (error: SharedGroupError) => void
  ): () => void {
    let stop: (() => void) | undefined;
    let stopped = false;
    const fail = (error: unknown) => {
      const shared = toSharedError(error);
      onError(
        shared instanceof SharedGroupError
          ? shared
          : new SharedGroupError('unavailable', String(error))
      );
    };
    this.uid().then(() => {
      if (stopped) return;
      stop = onSnapshot(
        doc(this.db, 'groups', groupId),
        { includeMetadataChanges: true },
        (snap) => {
          if (!snap.exists()) {
            // Without a connection the cache may simply not have it yet.
            if (!snap.metadata.fromCache) {
              onError(new SharedGroupError('not-found'));
            }
            return;
          }
          onNext({
            group: decodeGroup(groupId, snap.data()),
            fromCache: snap.metadata.fromCache,
            hasPendingWrites: snap.metadata.hasPendingWrites,
          });
        },
        fail
      );
    }, fail);
    return () => {
      stopped = true;
      stop?.();
    };
  }

  transact(
    groupId: GroupId,
    op: (current: Group) => Group,
    options: TransactOptions = {}
  ): Promise<TransactResult> {
    return mapped(async () => {
      await this.uid();
      const groupRef = doc(this.db, 'groups', groupId);
      return runTransaction(this.db, async (tx): Promise<TransactResult> => {
        const snap = await tx.get(groupRef);
        if (!snap.exists()) throw new SharedGroupError('not-found');
        const current = decodeGroup(groupId, snap.data());
        if (options.guard && !options.guard(current)) {
          return { ok: false, reason: 'conflict', current };
        }
        const next = op(structuredClone(current));
        const patches = diffGroup(current, next);
        if (patches.length > 0) {
          const [field, value, ...more] = patchArgs(patches);
          tx.update(groupRef, field as FieldPath, value, ...more);
        }
        const change =
          typeof options.change === 'function'
            ? options.change(current, next)
            : options.change;
        if (change) {
          tx.set(doc(collection(this.db, 'groups', groupId, 'changes')), {
            ...change,
            at: toTimestamp(change.at),
            expireAt: expireAt(),
          });
        }
        return { ok: true, group: canonicalOrder({ ...next, id: groupId }) };
      });
    });
  }

  addOffline(
    groupId: GroupId,
    entity: OfflineEntity,
    change?: NewSharedChange
  ): Promise<void> {
    return mapped(async () => {
      await this.uid();
      const [kind, value] =
        entity.kind === 'expense'
          ? (['expenses', entity.expense] as const)
          : (['payments', entity.payment] as const);
      // One batch: it waits in the offline queue and lands with its change.
      const batch = writeBatch(this.db);
      batch.update(
        doc(this.db, 'groups', groupId),
        new FieldPath(kind, value.id),
        value
      );
      if (change) {
        batch.set(doc(collection(this.db, 'groups', groupId, 'changes')), {
          ...change,
          at: toTimestamp(change.at),
          expireAt: expireAt(),
        });
      }
      await batch.commit();
    });
  }

  getLinks(groupId: GroupId): Promise<SharedGroupLinks> {
    return mapped(async () => {
      await this.uid();
      const snap = await getDoc(
        doc(this.db, 'groups', groupId, 'private', 'links')
      );
      if (!snap.exists()) throw new SharedGroupError('not-found');
      const { editCode, viewCode } = snap.data() as SharedGroupLinks;
      return { editCode, viewCode };
    });
  }

  rotateLink(
    groupId: GroupId,
    role: SharedRole,
    change?: NewSharedChange
  ): Promise<SharedGroupLinks> {
    return mapped(async () => {
      const current = await this.getLinks(groupId);
      const key = role === 'edit' ? 'editCode' : 'viewCode';
      const code = newCode();
      const now = Timestamp.now();
      const batch = writeBatch(this.db);
      batch.delete(doc(this.db, 'invites', current[key]));
      batch.set(doc(this.db, 'invites', code), {
        groupId,
        role,
        createdAt: now,
        expireAt: expireAt(),
      });
      batch.update(doc(this.db, 'groups', groupId, 'private', 'links'), {
        [key]: code,
      });
      if (change) {
        batch.set(doc(collection(this.db, 'groups', groupId, 'changes')), {
          ...change,
          at: toTimestamp(change.at),
          expireAt: expireAt(),
        });
      }
      await batch.commit();
      return { ...current, [key]: code };
    });
  }

  renew(groupId: GroupId): Promise<void> {
    return mapped(async () => {
      const uid = await this.uid();
      const batch = writeBatch(this.db);
      const until = expireAt();
      batch.update(doc(this.db, 'groups', groupId), { expireAt: until });
      batch.update(doc(this.db, 'groups', groupId, 'members', uid), {
        expireAt: until,
      });
      await batch.commit();
    });
  }

  leave(groupId: GroupId): Promise<void> {
    return mapped(async () => {
      const uid = await this.uid();
      await deleteDoc(doc(this.db, 'groups', groupId, 'members', uid));
    });
  }

  listChanges(
    groupId: GroupId,
    page: ChangesPage = {}
  ): Promise<SharedChange[]> {
    return mapped(async () => {
      await this.uid();
      const snap = await getDocs(
        query(
          collection(this.db, 'groups', groupId, 'changes'),
          ...(page.before ? [where('at', '<', toTimestamp(page.before))] : []),
          orderBy('at', 'desc'),
          ...(page.limit === undefined ? [] : [limit(page.limit)])
        )
      );
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          at: toIso(data.at),
          viewerMemberId: (data.viewerMemberId as string | null) ?? null,
          kind: String(data.kind),
          summary: String(data.summary),
        };
      });
    });
  }
}

/**
 * The gateway the app uses: the "divizy" project, with an offline cache that
 * keeps Pending expenses across reloads and tabs, and App Check on production.
 */
export function createFirestoreSharedGroupGateway(): FirestoreSharedGroupGateway {
  const existing = getApps()[0];
  const app: FirebaseApp = existing ?? initializeApp(firebaseConfig);
  if (
    !existing &&
    recaptchaSiteKey &&
    shouldUseAppCheck(recaptchaSiteKey, window.location.hostname)
  ) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }
  const firestore = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
  return new FirestoreSharedGroupGateway({ firestore, auth: getAuth(app) });
}
