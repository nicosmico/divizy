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
import {
  changeSentence,
  describeChange,
  historyBeforeSharing,
  linksRotatedChange,
} from './change';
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

describe('historyBeforeSharing', () => {
  const SHARED_AT = '2026-03-01T10:00:00.000Z';

  it('arma el historial de un grupo local: creación, gastos y pagos por fecha de creación, y la invitación', () => {
    const group = makeGroup({
      members: ['Ana', 'Beto', 'Caro'],
      expenses: [
        {
          id: 'e2',
          description: 'Bencina',
          amount: 30000,
          payer: 'Beto',
          among: ['Ana', 'Beto'],
          createdAt: '2026-02-10T09:00:00.000Z',
        },
        {
          id: 'e1',
          description: 'Supermercado',
          amount: 10000,
          payer: 'Ana',
          among: ['Ana', 'Beto'],
          createdAt: '2026-01-05T09:00:00.000Z',
        },
      ],
      payments: [
        {
          id: 'p1',
          from: 'Beto',
          to: 'Ana',
          amount: 2000,
          createdAt: '2026-01-20T09:00:00.000Z',
        },
      ],
    });

    expect(historyBeforeSharing(group, SHARED_AT)).toEqual([
      {
        at: group.createdAt,
        kind: 'group_created',
        summary: 'creó el grupo con Ana, Beto y Caro',
      },
      {
        at: '2026-01-05T09:00:00.000Z',
        kind: 'expense_added',
        summary: 'agregó Supermercado $10.000',
      },
      {
        at: '2026-01-20T09:00:00.000Z',
        kind: 'payment_added',
        summary: 'registró un pago de Beto a Ana $2.000',
      },
      {
        at: '2026-02-10T09:00:00.000Z',
        kind: 'expense_added',
        summary: 'agregó Bencina $30.000',
      },
      {
        at: SHARED_AT,
        kind: 'group_shared',
        summary: 'invitó a editar el grupo',
      },
    ]);
  });

  it.each([
    [[], 'creó el grupo'],
    [['Ana'], 'creó el grupo con Ana'],
    [['Ana', 'Beto'], 'creó el grupo con Ana y Beto'],
  ])('con miembros %j la creación dice «%s»', (members, summary) => {
    const [created] = historyBeforeSharing(makeGroup({ members }), SHARED_AT);
    expect(created?.summary).toBe(summary);
  });

  it('un grupo sin gastos ni pagos solo tiene la creación y la invitación', () => {
    const kinds = historyBeforeSharing(
      makeGroup({ members: ['Ana'] }),
      SHARED_AT
    ).map((c) => c.kind);
    expect(kinds).toEqual(['group_created', 'group_shared']);
  });
});
