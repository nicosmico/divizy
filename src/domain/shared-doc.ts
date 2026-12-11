import type {
  Expense,
  ExpenseId,
  Group,
  GroupId,
  Payment,
  PaymentId,
} from './types';

/**
 * A Shared group as it is stored remotely (ADR 0015), without any storage
 * library in sight. Expenses and payments are maps keyed by id, so two
 * expenses added offline from different phones land in different keys and
 * never overwrite each other. Members stay a list: their order decides who
 * gets the remainder, and changing them needs a connection anyway.
 */
export interface SharedGroupDoc {
  schemaVersion: typeof SHARED_DOC_VERSION;
  name: string;
  currency: Group['currency'];
  recordPayments: boolean;
  members: Group['members'];
  expenses: Record<ExpenseId, Expense>;
  payments: Record<PaymentId, Payment>;
  createdAt: string;
  updatedAt: string;
}

export const SHARED_DOC_VERSION = 1;

/** Top-level fields of the document that a patch replaces as a whole. */
type ScalarField =
  | 'name'
  | 'currency'
  | 'recordPayments'
  | 'members'
  | 'createdAt'
  | 'updatedAt';

/**
 * One change to a `SharedGroupDoc`. A path is either a top-level field or an
 * entity inside `expenses` / `payments`, so a storage adapter can turn it into
 * a field-level update.
 */
export type SharedDocPatch =
  | { op: 'set'; path: readonly [ScalarField]; value: unknown }
  | { op: 'set'; path: readonly ['expenses', ExpenseId]; value: Expense }
  | { op: 'set'; path: readonly ['payments', PaymentId]; value: Payment }
  | { op: 'delete'; path: readonly ['expenses' | 'payments', string] };

const SCALAR_FIELDS: readonly ScalarField[] = [
  'name',
  'currency',
  'recordPayments',
  'members',
  'createdAt',
  'updatedAt',
];

/** Expenses or payments in the canonical order: `createdAt`, then id. */
function byCreation<T extends { id: string; createdAt: string }>(
  items: Iterable<T>
): T[] {
  return [...items].sort((a, b) =>
    a.createdAt !== b.createdAt
      ? a.createdAt < b.createdAt
        ? -1
        : 1
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0
  );
}

function byId<T extends { id: string }>(
  items: readonly T[]
): Record<string, T> {
  const map: Record<string, T> = {};
  for (const item of items) map[item.id] = item;
  return map;
}

export function toSharedDoc(group: Group): SharedGroupDoc {
  return {
    schemaVersion: SHARED_DOC_VERSION,
    name: group.name,
    currency: group.currency,
    recordPayments: group.recordPayments,
    members: group.members,
    expenses: byId(group.expenses),
    payments: byId(group.payments),
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

/**
 * The group a document describes. A map has no order, so expenses and payments
 * come back by `createdAt` and then id (`canonicalOrder`). It does not validate:
 * see `partitionValidEntities`.
 */
export function fromSharedDoc(id: GroupId, doc: SharedGroupDoc): Group {
  return {
    id,
    name: doc.name,
    currency: doc.currency,
    recordPayments: doc.recordPayments,
    members: doc.members,
    expenses: byCreation(Object.values(doc.expenses)),
    payments: byCreation(Object.values(doc.payments)),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/** The same group with expenses and payments in the order `fromSharedDoc` gives. */
export function canonicalOrder(group: Group): Group {
  return {
    ...group,
    expenses: byCreation(group.expenses),
    payments: byCreation(group.payments),
  };
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter(
    (k) => (a as Record<string, unknown>)[k] !== undefined
  );
  const kb = Object.keys(b).filter(
    (k) => (b as Record<string, unknown>)[k] !== undefined
  );
  if (ka.length !== kb.length) return false;
  return ka.every((k) =>
    deepEqual(
      (a as Record<string, unknown>)[k],
      (b as Record<string, unknown>)[k]
    )
  );
}

function diffEntities<T extends { id: string }>(
  kind: 'expenses' | 'payments',
  prev: readonly T[],
  next: readonly T[]
): SharedDocPatch[] {
  const patches: SharedDocPatch[] = [];
  const before = byId(prev);
  const after = byId(next);
  for (const item of next) {
    if (!deepEqual(before[item.id], item)) {
      patches.push({
        op: 'set',
        path: [kind, item.id],
        value: item,
      } as unknown as SharedDocPatch);
    }
  }
  for (const item of prev) {
    if (!(item.id in after)) {
      patches.push({ op: 'delete', path: [kind, item.id] });
    }
  }
  return patches;
}

/**
 * The smallest set of patches that turns `prev`'s document into `next`'s:
 * changed top-level fields, and each expense or payment that was added,
 * changed or removed. Order of expenses and payments is ignored (a map has
 * none). Both groups must be the same group.
 */
export function diffGroup(prev: Group, next: Group): SharedDocPatch[] {
  const a = toSharedDoc(prev);
  const b = toSharedDoc(next);
  const patches: SharedDocPatch[] = [];
  for (const field of SCALAR_FIELDS) {
    if (!deepEqual(a[field], b[field])) {
      patches.push({ op: 'set', path: [field], value: b[field] });
    }
  }
  patches.push(...diffEntities('expenses', prev.expenses, next.expenses));
  patches.push(...diffEntities('payments', prev.payments, next.payments));
  return patches;
}

/** Applies patches the way a storage adapter would. Returns a new document. */
export function applySharedDocPatches(
  doc: SharedGroupDoc,
  patches: readonly SharedDocPatch[]
): SharedGroupDoc {
  const next: SharedGroupDoc = {
    ...doc,
    expenses: { ...doc.expenses },
    payments: { ...doc.payments },
  };
  for (const patch of patches) {
    if (patch.path.length === 1) {
      (next as unknown as Record<string, unknown>)[patch.path[0]] = (
        patch as { value: unknown }
      ).value;
      continue;
    }
    const [kind, id] = patch.path;
    const map = next[kind] as Record<string, unknown>;
    if (patch.op === 'delete') delete map[id];
    else map[id] = patch.value;
  }
  return next;
}
