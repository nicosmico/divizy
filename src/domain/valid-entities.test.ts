import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeBalances } from './balances';
import { groupArb } from './test-utils/arbitraries';
import { makeExpense, makeGroup, makePayment } from './test-utils/fixtures';
import { getGroupIssues } from './validation';
import { partitionValidEntities } from './valid-entities';
import type { Group } from './types';

const group = () =>
  makeGroup({
    members: ['Ana', 'Beto'],
    expenses: [{ amount: 1000, payer: 'Ana', among: ['Ana', 'Beto'] }],
    payments: [{ from: 'Beto', to: 'Ana', amount: 500 }],
  });

function partitioned(g: Group) {
  const result = partitionValidEntities(g);
  if (!result.ok) throw new Error(result.issues.join(', '));
  return result;
}

describe('partitionValidEntities', () => {
  it('un grupo válido queda igual y sin nada apartado', () => {
    const result = partitioned(group());
    expect(result.group).toEqual(group());
    expect(result.invalid).toEqual([]);
  });

  it.each([
    [
      'partes que no suman',
      {
        amount: 1000,
        payer: 'Ana',
        among: ['Ana', 'Beto'],
        split: {
          type: 'exact' as const,
          participantIds: ['Ana', 'Beto'],
          amounts: { Ana: 100, Beto: 100 },
        },
      },
      'invalid_split',
    ],
    [
      'pagador que ya no está',
      { amount: 1000, payer: 'Carla', among: ['Ana'] },
      'payer_not_found',
    ],
    [
      'participante que ya no está',
      { amount: 1000, payer: 'Ana', among: ['Ana', 'Carla'] },
      'participant_not_found',
    ],
    [
      'sin participantes',
      { amount: 1000, payer: 'Ana', among: [] },
      'no_participants',
    ],
    [
      'monto con decimales',
      { amount: 10.5, payer: 'Ana', among: ['Ana'] },
      'invalid_amount',
    ],
    [
      'monto cero',
      { amount: 0, payer: 'Ana', among: ['Ana'] },
      'invalid_amount',
    ],
    [
      'descripción vacía',
      { amount: 1, payer: 'Ana', among: ['Ana'], description: '  ' },
      'invalid_description',
    ],
    [
      'fecha inválida',
      { amount: 1, payer: 'Ana', among: ['Ana'], date: '2026-13-40' },
      'invalid_date',
    ],
  ])('aparta un gasto con %s', (_, spec, code) => {
    const bad = makeExpense({ id: 'malo', ...spec });
    const g = { ...group(), expenses: [...group().expenses, bad] };
    const result = partitioned(g);
    expect(result.group.expenses.map((e) => e.id)).toEqual(['e1']);
    expect(result.invalid).toEqual([
      {
        kind: 'expense',
        expense: bad,
        error: expect.objectContaining({ code }),
      },
    ]);
  });

  it.each([
    [
      'a sí mismo',
      { from: 'Ana', to: 'Ana', amount: 1 },
      'same_member_payment',
    ],
    [
      'con alguien que no está',
      { from: 'Carla', to: 'Ana', amount: 1 },
      'member_not_found',
    ],
    [
      'de monto negativo',
      { from: 'Beto', to: 'Ana', amount: -5 },
      'invalid_amount',
    ],
  ])('aparta un pago %s', (_, spec, code) => {
    const bad = makePayment({ id: 'malo', ...spec });
    const result = partitioned({
      ...group(),
      payments: [...group().payments, bad],
    });
    expect(result.group.payments.map((p) => p.id)).toEqual(['p1']);
    expect(result.invalid[0]).toMatchObject({
      kind: 'payment',
      error: { code },
    });
  });

  it('aparta el segundo gasto con un id repetido', () => {
    const g = group();
    const copy = { ...g.expenses[0]!, amount: 5 };
    const result = partitioned({ ...g, expenses: [...g.expenses, copy] });
    expect(result.group.expenses).toEqual(g.expenses);
    expect(result.invalid[0]).toMatchObject({
      error: { code: 'duplicate_id' },
    });
  });

  it.each([
    ['nombre vacío', (g: Group) => ({ ...g, name: '' })],
    [
      'moneda desconocida',
      (g: Group) => ({ ...g, currency: 'XXX' as Group['currency'] }),
    ],
    [
      'miembros repetidos',
      (g: Group) => ({ ...g, members: [...g.members, g.members[0]!] }),
    ],
    [
      'avatar inválido',
      (g: Group) => ({
        ...g,
        members: [
          { ...g.members[0]!, avatar: { color: 99, seed: 'x' } },
          g.members[1]!,
        ],
      }),
    ],
  ])('un problema del grupo (%s) no se puede apartar', (_, broken) => {
    const result = partitionValidEntities(broken(group()));
    expect(result.ok).toBe(false);
  });

  it('propiedad: lo que queda cumple todas las invariantes y sus saldos suman 0', () => {
    const memberIdArb = fc.constantFrom('m0', 'm1', 'fantasma');
    fc.assert(
      fc.property(
        groupArb({ splits: ['equal', 'exact', 'percent', 'shares'] }),
        fc.array(
          fc.record({
            amount: fc.oneof(
              fc.integer({ min: -5, max: 5000 }),
              fc.double({ min: 0, max: 10, noNaN: true })
            ),
            payer: memberIdArb,
            among: fc.uniqueArray(memberIdArb, { maxLength: 3 }),
          }),
          { maxLength: 4 }
        ),
        (valid, junk) => {
          const extra = junk.map((spec, i) =>
            makeExpense({ id: `junk${i}`, ...spec })
          );
          const result = partitioned({
            ...valid,
            expenses: [...valid.expenses, ...extra],
          });
          expect(getGroupIssues(result.group)).toEqual([]);
          const total = computeBalances(result.group).reduce(
            (s, b) => s + b.balance,
            0
          );
          expect(total).toBe(0);
          expect(result.group.expenses.length + result.invalid.length).toBe(
            valid.expenses.length + extra.length
          );
        }
      )
    );
  });
});
