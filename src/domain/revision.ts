import type { Expense, Payment } from './types';

/** The entity's revision; data saved before revisions existed counts as 0. */
export function revisionOf(
  entity: Pick<Expense | Payment, 'revision'>
): number {
  return entity.revision ?? 0;
}
