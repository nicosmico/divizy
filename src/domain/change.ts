import { formatAmount } from './money';
import type { Expense, Group, MemberId, Payment } from './types';

/** What a change in the History of changes did (ADR 0015). */
export type ChangeKind =
  | 'expense_added'
  | 'expense_edited'
  | 'expense_removed'
  | 'payment_added'
  | 'payment_removed'
  | 'member_added'
  | 'member_renamed'
  | 'member_avatar'
  | 'member_removed'
  | 'group_renamed'
  | 'currency_changed'
  | 'record_payments_on'
  | 'record_payments_off'
  | 'links_rotated'
  | 'group_created'
  | 'group_shared';

export interface ChangeDescription {
  kind: ChangeKind;
  /** The sentence without who did it: «eliminó Supermercado $10.000». */
  summary: string;
}

function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((i) => [i.id, i]));
}

function nameIn(groups: Group[], id: MemberId): string {
  for (const g of groups) {
    const m = g.members.find((x) => x.id === id);
    if (m) return m.name;
  }
  return 'alguien';
}

function expenseText(e: Expense, g: Group): string {
  return `${e.description} ${formatAmount(e.amount, g.currency)}`;
}

function paymentText(p: Payment, prev: Group, next: Group): string {
  return `un pago de ${nameIn([next, prev], p.fromId)} a ${nameIn([next, prev], p.toId)} ${formatAmount(p.amount, next.currency)}`;
}

/**
 * The one line the History of changes shows for an operation, from the group
 * before and after it. With several differences (removing a member also
 * changes expenses), the main one wins: members, then expenses, then
 * payments, then the group's settings. `null` when nothing a person would
 * notice changed (for example, only `updatedAt`).
 */
export function describeChange(
  prev: Group,
  next: Group
): ChangeDescription | null {
  const before = byId(prev.members);
  const after = byId(next.members);
  for (const m of prev.members) {
    if (!after.has(m.id)) {
      return { kind: 'member_removed', summary: `sacó a ${m.name} del grupo` };
    }
  }
  for (const m of next.members) {
    const old = before.get(m.id);
    if (!old) return { kind: 'member_added', summary: `agregó a ${m.name}` };
    if (old.name !== m.name) {
      return {
        kind: 'member_renamed',
        summary: `le cambió el nombre a ${old.name}: ahora es ${m.name}`,
      };
    }
    if (
      old.avatar.color !== m.avatar.color ||
      old.avatar.seed !== m.avatar.seed
    ) {
      return {
        kind: 'member_avatar',
        summary: `le cambió la cara a ${m.name}`,
      };
    }
  }

  const oldExpenses = byId(prev.expenses);
  const newExpenses = byId(next.expenses);
  for (const e of next.expenses) {
    const old = oldExpenses.get(e.id);
    if (!old) {
      return {
        kind: 'expense_added',
        summary: `agregó ${expenseText(e, next)}`,
      };
    }
    if (JSON.stringify(old) !== JSON.stringify(e)) {
      return {
        kind: 'expense_edited',
        summary: `editó ${expenseText(e, next)}`,
      };
    }
  }
  for (const e of prev.expenses) {
    if (!newExpenses.has(e.id)) {
      return {
        kind: 'expense_removed',
        summary: `eliminó ${expenseText(e, prev)}`,
      };
    }
  }

  const oldPayments = byId(prev.payments);
  const newPayments = byId(next.payments);
  for (const p of next.payments) {
    if (!oldPayments.has(p.id)) {
      return {
        kind: 'payment_added',
        summary: `registró ${paymentText(p, prev, next)}`,
      };
    }
  }
  for (const p of prev.payments) {
    if (!newPayments.has(p.id)) {
      return {
        kind: 'payment_removed',
        summary: `eliminó ${paymentText(p, prev, next)}`,
      };
    }
  }

  if (prev.name !== next.name) {
    return {
      kind: 'group_renamed',
      summary: `cambió el nombre del grupo a ${next.name}`,
    };
  }
  if (prev.currency !== next.currency) {
    return {
      kind: 'currency_changed',
      summary: `cambió la moneda a ${next.currency}`,
    };
  }
  if (prev.recordPayments !== next.recordPayments) {
    return next.recordPayments
      ? { kind: 'record_payments_on', summary: 'activó «Registrar pagos»' }
      : { kind: 'record_payments_off', summary: 'desactivó «Registrar pagos»' };
  }
  return null;
}

/** Recorded by «Cambiar link» (#45). */
export function linksRotatedChange(role: 'edit' | 'view'): ChangeDescription {
  return {
    kind: 'links_rotated',
    summary:
      role === 'edit'
        ? 'cambió el link para editar'
        : 'cambió el link para ver',
  };
}

/** A History line with its time (ISO). */
export interface DatedChange extends ChangeDescription {
  at: string;
}

function namesList(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

/**
 * The History of changes of a local group at the moment it is shared (#47):
 * a local group keeps no log, so it is rebuilt from what it has now. The
 * group's creation (with its current members), each expense and payment at
 * its `createdAt`, and the sharing itself at `sharedAt`, oldest first. Edits
 * and deletions made before sharing are not known and are left out.
 */
export function historyBeforeSharing(
  group: Group,
  sharedAt: string
): DatedChange[] {
  const members = group.members.map((m) => m.name);
  const created: DatedChange = {
    at: group.createdAt,
    kind: 'group_created',
    summary:
      members.length > 0
        ? `creó el grupo con ${namesList(members)}`
        : 'creó el grupo',
  };
  const entities: DatedChange[] = [
    ...group.expenses.map((e) => ({
      at: e.createdAt,
      kind: 'expense_added' as const,
      summary: `agregó ${expenseText(e, group)}`,
    })),
    ...group.payments.map((p) => ({
      at: p.createdAt,
      kind: 'payment_added' as const,
      summary: `registró ${paymentText(p, group, group)}`,
    })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return [
    created,
    ...entities,
    { at: sharedAt, kind: 'group_shared', summary: 'invitó a editar el grupo' },
  ];
}

/** «Ana eliminó Supermercado $10.000»; without a known Viewer, «Alguien …». */
export function changeSentence(
  summary: string,
  viewerName: string | null
): string {
  return `${viewerName ?? 'Alguien'} ${summary}`;
}
