import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { withoutMissingMembers } from './repair-expense';
import { makeExpense, makeGroup } from './test-utils/fixtures';
import { validateExpenseFields } from './validation';

const group = makeGroup({ members: ['Ana', 'Beto'] });

describe('withoutMissingMembers', () => {
  it.each([
    {
      case: 'un gasto válido queda igual',
      expense: makeExpense({
        amount: 1000,
        payer: 'Ana',
        among: ['Ana', 'Beto'],
      }),
      payer: 'Ana',
      split: { type: 'equal', participantIds: ['Ana', 'Beto'] },
    },
    {
      case: 'quita a quien ya no está de la división',
      expense: makeExpense({
        amount: 1000,
        payer: 'Ana',
        among: ['Ana', 'Beto', 'Carla'],
      }),
      payer: 'Ana',
      split: { type: 'equal', participantIds: ['Ana', 'Beto'] },
    },
    {
      case: 'un pagador que ya no está pasa a ser el primer participante',
      expense: makeExpense({ amount: 1000, payer: 'Carla', among: ['Beto'] }),
      payer: 'Beto',
      split: { type: 'equal', participantIds: ['Beto'] },
    },
    {
      case: 'sin participantes que queden, se divide entre todos',
      expense: makeExpense({ amount: 1000, payer: 'Carla', among: ['Carla'] }),
      payer: 'Ana',
      split: { type: 'equal', participantIds: ['Ana', 'Beto'] },
    },
    {
      case: 'montos con alguien que ya no está pasan a partes iguales',
      expense: makeExpense({
        amount: 1000,
        payer: 'Ana',
        among: [],
        split: {
          type: 'exact',
          participantIds: ['Ana', 'Carla'],
          amounts: { Ana: 400, Carla: 600 },
        },
      }),
      payer: 'Ana',
      split: { type: 'equal', participantIds: ['Ana'] },
    },
    {
      case: 'montos sin nadie que falte se mantienen',
      expense: makeExpense({
        amount: 1000,
        payer: 'Ana',
        among: [],
        split: {
          type: 'exact',
          participantIds: ['Ana', 'Beto'],
          amounts: { Ana: 400, Beto: 600 },
        },
      }),
      payer: 'Ana',
      split: {
        type: 'exact',
        participantIds: ['Ana', 'Beto'],
        amounts: { Ana: 400, Beto: 600 },
      },
    },
  ])('$case', ({ expense, payer, split }) => {
    const repaired = withoutMissingMembers(group, expense);
    expect(repaired.payerId).toBe(payer);
    expect(repaired.split).toEqual(split);
    expect(repaired.id).toBe(expense.id);
    expect(repaired.amount).toBe(expense.amount);
  });

  it('con un monto válido, el resultado siempre pasa la validación del grupo', () => {
    const names = ['Ana', 'Beto', 'Carla', 'Dani'];
    fc.assert(
      fc.property(
        fc.constantFrom(...names),
        fc.subarray(names),
        fc.integer({ min: 1, max: 1_000_000 }),
        (payer, among, amount) => {
          const expense = makeExpense({ amount, payer, among });
          const result = validateExpenseFields(
            group,
            withoutMissingMembers(group, expense)
          );
          expect(result.ok).toBe(true);
        }
      )
    );
  });
});
