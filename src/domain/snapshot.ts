import type { CurrencyCode } from './currency';
import { splitValuesOf } from './split';
import type {
  Expense,
  Group,
  GroupId,
  Member,
  MemberId,
  Payment,
  Split,
} from './types';
import { getGroupIssues } from './validation';

/**
 * Fixed copy of a group at a moment in time, with ids replaced by positions
 * (`m0`, `e0`, `p0`...). The capture links that carried it are gone (decision
 * 246); it remains the step between a group and its editable copy
 * (`copySnapshotAsGroup`, ADR 0013).
 */
export interface Snapshot {
  sourceGroupId: GroupId;
  /** ISO timestamp (canonical: `toISOString()`). */
  takenAt: string;
  name: string;
  /** The group's currency: every amount in the capture is in it (ADR 0009). */
  currency: CurrencyCode;
  members: Member[];
  expenses: Expense[];
  payments: Payment[];
}

/** Canonical ISO form of a timestamp, or `fallback` when it is not a date. */
function canonicalIso(value: string, fallback: string): string {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? fallback : new Date(ms).toISOString();
}

/** The split with member ids replaced by `m<position>`, participants sorted by position. */
function positionalSplit(
  split: Split,
  position: (id: MemberId) => number
): Split {
  const participantIds = split.participantIds
    .map(position)
    .sort((a, b) => a - b)
    .map((p) => `m${p}`);
  const values = splitValuesOf(split);
  if (!values) return { type: 'equal', participantIds };
  const moved = Object.fromEntries(
    split.participantIds.map((id) => [`m${position(id)}`, values[id]])
  );
  switch (split.type) {
    case 'exact':
      return { type: 'exact', participantIds, amounts: moved };
    case 'percent':
      return { type: 'percent', participantIds, basisPoints: moved };
    default:
      return { type: 'shares', participantIds, parts: moved };
  }
}

/**
 * Copies `group` into a snapshot taken at `takenAt`. Ids become positions,
 * participants are sorted by member position and timestamps are written in
 * canonical form, so the same group always gives the same snapshot and
 * `decode(encode(snapshot))` equals `snapshot`.
 */
export function createSnapshot(group: Group, takenAt: string): Snapshot {
  const taken = canonicalIso(takenAt, new Date(0).toISOString());
  const memberIndex = new Map<MemberId, number>(
    group.members.map((m, i) => [m.id, i])
  );
  const position = (id: MemberId) => memberIndex.get(id) ?? -1;
  return {
    sourceGroupId: group.id,
    takenAt: taken,
    name: group.name,
    currency: group.currency,
    members: group.members.map((m, i) => ({
      id: `m${i}`,
      name: m.name,
      avatar: { color: m.avatar.color, seed: m.avatar.seed },
    })),
    expenses: group.expenses.map((e, i) => ({
      id: `e${i}`,
      description: e.description,
      amount: e.amount,
      payerId: `m${position(e.payerId)}`,
      split: positionalSplit(e.split, position),
      date: e.date,
      createdAt: canonicalIso(e.createdAt, taken),
    })),
    payments: group.payments.map((p, i) => ({
      id: `p${i}`,
      fromId: `m${position(p.fromId)}`,
      toId: `m${position(p.toId)}`,
      amount: p.amount,
      date: p.date,
      createdAt: canonicalIso(p.createdAt, taken),
    })),
  };
}

/**
 * The snapshot as a `Group`, so every calculation and screen that works on a
 * group works on a snapshot. The group id is the `sourceGroupId`; `createdAt`
 * and `updatedAt` are the moment of the capture.
 */
export function snapshotToGroup(snapshot: Snapshot): Group {
  return {
    id: snapshot.sourceGroupId,
    name: snapshot.name,
    currency: snapshot.currency,
    // The flag does not travel in a capture: it records payments only if it has any (ADR 0014).
    recordPayments: snapshot.payments.length > 0,
    members: snapshot.members,
    expenses: snapshot.expenses,
    payments: snapshot.payments,
    createdAt: snapshot.takenAt,
    updatedAt: snapshot.takenAt,
  };
}

/** Broken invariants of a snapshot (empty when it is valid). */
export function getSnapshotIssues(snapshot: Snapshot): string[] {
  const issues: string[] = [];
  if (snapshot.sourceGroupId.length === 0) issues.push('empty sourceGroupId');
  if (Number.isNaN(Date.parse(snapshot.takenAt))) {
    issues.push('invalid takenAt');
  }
  for (const e of snapshot.expenses) {
    if (Number.isNaN(Date.parse(e.createdAt))) {
      issues.push(`expense ${e.id}: invalid createdAt`);
    }
  }
  for (const p of snapshot.payments) {
    if (Number.isNaN(Date.parse(p.createdAt))) {
      issues.push(`payment ${p.id}: invalid createdAt`);
    }
  }
  return [...issues, ...getGroupIssues(snapshotToGroup(snapshot))];
}
