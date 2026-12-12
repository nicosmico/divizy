import { describe, expect, it } from 'vitest';
import {
  addExpense,
  addPayment,
  addMember,
  removeExpense,
  removePayment,
  renameMember,
  setRecordPayments,
  updateExpense,
  removeMember,
} from './group';
import { changeSentence, describeChange, linksRotatedChange } from './change';
import { makeGroup } from './test-utils/fixtures';
import type { Group, Result } from './types';

const NOW = '2026-12-12T10:00:00.000Z';

function base(): Group {
  return makeGroup({
    members: ['Ana', 'Beto'],
    expenses: [
      {
        id: 'e1',
        description: 'Supermercado',
        amount: 10000,
        payer: 'Ana',
        among: ['Ana', 'Beto'],
      },
    ],
    payments: [{ id: 'p1', from: 'Beto', to: 'Ana', amount: 2000 }],
  });
}

function value(result: Result<Group>): Group {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

describe('describeChange', () => {
  const withCarla = () =>
    value(addMember(base(), { id: 'Carla', name: 'Carla' }));
  const noPayments = () => ({ ...base(), payments: [] });
  it.each<[string, (g: Group) => Group, string, string, (() => Group)?]>([
    [
      'agregar un gasto',
      (g) =>
        value(
          addExpense(g, {
            id: 'e2',
            description: 'Pizza',
            amount: 9000,
            payerId: 'Beto',
            split: { type: 'equal', participantIds: ['Ana', 'Beto'] },
            date: '2026-12-12',
            createdAt: NOW,
          })
        ),
      'expense_added',
      'agregó Pizza $9.000',
    ],
    [
      'editar un gasto',
      (g) =>
        value(
          updateExpense(g, 'e1', {
            description: 'Súper',
            amount: 12000,
            payerId: 'Ana',
            split: { type: 'equal', participantIds: ['Ana', 'Beto'] },
            date: g.expenses[0]!.date,
          })
        ),
      'expense_edited',
      'editó Súper $12.000',
    ],
    [
      'eliminar un gasto',
      (g) => value(removeExpense(g, 'e1')),
      'expense_removed',
      'eliminó Supermercado $10.000',
    ],
    [
      'registrar un pago',
      (g) =>
        value(
          addPayment(g, {
            id: 'p2',
            fromId: 'Beto',
            toId: 'Ana',
            amount: 3000,
            date: '2026-12-12',
            createdAt: NOW,
          })
        ),
      'payment_added',
      'registró un pago de Beto a Ana $3.000',
    ],
    [
      'eliminar un pago',
      (g) => value(removePayment(g, 'p1')),
      'payment_removed',
      'eliminó un pago de Beto a Ana $2.000',
    ],
    [
      'agregar un miembro',
      (g) => value(addMember(g, { id: 'Carla', name: 'Carla' })),
      'member_added',
      'agregó a Carla',
    ],
    [
      'renombrar un miembro',
      (g) => value(renameMember(g, 'Beto', 'Roberto')),
      'member_renamed',
      'le cambió el nombre a Beto: ahora es Roberto',
    ],
    [
      'sacar a un miembro (gana sobre los gastos que cambian)',
      (g) => value(removeMember(g, 'Carla', { type: 'none' })),
      'member_removed',
      'sacó a Carla del grupo',
      withCarla,
    ],
    [
      'cambiar el nombre del grupo',
      (g) => ({ ...g, name: 'Viaje' }),
      'group_renamed',
      'cambió el nombre del grupo a Viaje',
    ],
    [
      'cambiar la moneda',
      (g) => ({ ...g, currency: 'USD' }),
      'currency_changed',
      'cambió la moneda a USD',
    ],
    [
      'desactivar Registrar pagos',
      (g) => value(setRecordPayments(g, false)),
      'record_payments_off',
      'desactivó «Registrar pagos»',
      noPayments,
    ],
  ])('%s', (_name, op, kind, summary, prev = base) => {
    const before = prev();
    expect(describeChange(before, op(before))).toEqual({ kind, summary });
  });

  it('sin cambios visibles no describe nada', () => {
    expect(describeChange(base(), { ...base(), updatedAt: NOW })).toBeNull();
  });

  it('cambiar un link', () => {
    expect(linksRotatedChange('view').summary).toBe('cambió el link para ver');
  });
});

describe('changeSentence', () => {
  it.each([
    ['Ana', 'Ana eliminó Supermercado $10.000'],
    [null, 'Alguien eliminó Supermercado $10.000'],
  ])('con Viewer %s', (viewer, expected) => {
    expect(changeSentence('eliminó Supermercado $10.000', viewer)).toBe(
      expected
    );
  });
});
