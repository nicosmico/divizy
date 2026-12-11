import { validateAvatar } from './avatar';
import { isCurrencyCode } from './currency';
import {
  validateExpenseFields,
  validateGroupName,
  validateMemberName,
  validatePaymentFields,
} from './validation';
import type { DomainError, Expense, Group, Payment } from './types';

/** An expense or payment set aside because it breaks a domain invariant. */
export type InvalidEntity =
  | { kind: 'expense'; expense: Expense; error: DomainError }
  | { kind: 'payment'; payment: Payment; error: DomainError };

export type EntityPartition =
  /** The group itself (name, currency or members) is broken. */
  | { ok: false; issues: string[] }
  /** `group` holds only what is valid; `invalid` lists what was set aside. */
  | { ok: true; group: Group; invalid: InvalidEntity[] };

const DUPLICATE: DomainError = {
  code: 'duplicate_id',
  message: 'Hay otro igual con el mismo identificador.',
};

/** Problems of the group that no single expense or payment explains. */
function groupLevelIssues(group: Group): string[] {
  const issues: string[] = [];
  if (!isCurrencyCode(group.currency)) issues.push('invalid currency');
  const name = validateGroupName(group.name);
  if (!name.ok || name.value !== group.name) issues.push('invalid group name');
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const member of group.members) {
    if (ids.has(member.id)) issues.push(`duplicate member id ${member.id}`);
    ids.add(member.id);
    if (!validateMemberName({ members: [] }, member.name).ok) {
      issues.push(`invalid member name ${member.id}`);
    }
    const key = member.name.trim().toLowerCase();
    if (names.has(key)) issues.push(`duplicate member name ${member.name}`);
    names.add(key);
    if (!member.avatar || !validateAvatar(member.avatar).ok) {
      issues.push(`invalid member avatar ${member.id}`);
    }
  }
  return issues;
}

/**
 * Splits a group read from shared storage into what can be counted and what
 * cannot (ADR 0015). Someone with the Edit link can write data that the
 * security rules accept but the domain does not (shares that do not add up, a
 * payer who left). Instead of rejecting the whole group, each such expense or
 * payment is set aside with the reason, so balances keep adding up. A broken
 * name, currency or member list cannot be set aside: that is `ok: false`.
 *
 * The same check tells which Pending expenses no longer fit the current group.
 */
export function partitionValidEntities(group: Group): EntityPartition {
  const issues = groupLevelIssues(group);
  if (issues.length > 0) return { ok: false, issues };

  const invalid: InvalidEntity[] = [];
  const expenses: Expense[] = [];
  const seenExpenses = new Set<string>();
  for (const expense of group.expenses) {
    if (seenExpenses.has(expense.id)) {
      invalid.push({ kind: 'expense', expense, error: DUPLICATE });
      continue;
    }
    seenExpenses.add(expense.id);
    const result = validateExpenseFields(group, expense);
    if (result.ok) expenses.push(expense);
    else invalid.push({ kind: 'expense', expense, error: result.error });
  }

  const payments: Payment[] = [];
  const seenPayments = new Set<string>();
  for (const payment of group.payments) {
    if (seenPayments.has(payment.id)) {
      invalid.push({ kind: 'payment', payment, error: DUPLICATE });
      continue;
    }
    seenPayments.add(payment.id);
    const result = validatePaymentFields(group, payment);
    if (result.ok) payments.push(payment);
    else invalid.push({ kind: 'payment', payment, error: result.error });
  }

  return { ok: true, group: { ...group, expenses, payments }, invalid };
}
