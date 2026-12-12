import type { Expense, Group } from './types';

/**
 * The expense with what no longer fits the group taken out, as the starting
 * point to save it again (spec, "Sin conexión": Revisar on a Pending expense
 * that could not be saved).
 *
 * - Participants who are no longer members are dropped; if none is left, it
 *   is divided among everyone.
 * - A payer who is no longer a member becomes the first remaining participant.
 * - If a participant was dropped from a split by amounts, percentages or
 *   parts, it is recalculated as equal parts: the old values no longer add up.
 *
 * It does not check the amount or the description: the form does.
 */
export function withoutMissingMembers(group: Group, expense: Expense): Expense {
  const memberIds = new Set(group.members.map((m) => m.id));
  const kept = expense.split.participantIds.filter((id) => memberIds.has(id));
  const dropped =
    kept.length === 0 || kept.length !== expense.split.participantIds.length;
  const participantIds =
    kept.length > 0 ? kept : group.members.map((m) => m.id);
  const payerId = memberIds.has(expense.payerId)
    ? expense.payerId
    : (participantIds[0] ?? expense.payerId);
  const split: Expense['split'] = dropped
    ? { type: 'equal', participantIds }
    : expense.split;
  return { ...expense, payerId, split };
}
