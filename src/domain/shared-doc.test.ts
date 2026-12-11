import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addExpense,
  addPayment,
  removeExpense,
  removeMember,
  renameGroup,
  updateExpense,
} from './group';
import { computeBalances } from './balances';
import {
  applySharedDocPatches,
  canonicalOrder,
  diffGroup,
  fromSharedDoc,
  toSharedDoc,
} from './shared-doc';
import { groupArb } from './test-utils/arbitraries';
import { makeGroup, NOW } from './test-utils/fixtures';
import type { Group } from './types';

const ALL_SPLITS = ['equal', 'exact', 'percent', 'shares'] as const;

function unwrap(result: { ok: boolean; value?: Group }): Group {
  if (!result.ok || !result.value) throw new Error('operation failed');
  return result.value;
}

const base = () =>
  makeGroup({
    members: ['Ana', 'Beto', 'Carla'],
    expenses: [
      { amount: 3000, payer: 'Ana', among: ['Ana', 'Beto', 'Carla'] },
      { amount: 1000, payer: 'Beto', among: ['Beto', 'Carla'] },
    ],
    payments: [{ from: 'Carla', to: 'Ana', amount: 500 }],
  });

describe('documento compartido', () => {
  it('guarda gastos y pagos por id y los miembros en orden', () => {
    const doc = toSharedDoc(base());
    expect(Object.keys(doc.expenses)).toEqual(['e1', 'e2']);
    expect(doc.payments.p1?.amount).toBe(500);
    expect(doc.members.map((m) => m.id)).toEqual(['Ana', 'Beto', 'Carla']);
    expect(doc.schemaVersion).toBe(1);
  });

  it('al leer ordena por createdAt y luego por id', () => {
    const group = makeGroup({
      members: ['Ana', 'Beto'],
      expenses: [
        { id: 'z', amount: 10, payer: 'Ana', among: ['Beto'], createdAt: NOW },
        {
          id: 'a',
          amount: 20,
          payer: 'Ana',
          among: ['Beto'],
          createdAt: '2025-12-31T00:00:00.000Z',
        },
        { id: 'b', amount: 30, payer: 'Ana', among: ['Beto'], createdAt: NOW },
      ],
    });
    const back = fromSharedDoc('g1', toSharedDoc(group));
    expect(back.expenses.map((e) => e.id)).toEqual(['a', 'b', 'z']);
  });

  it('propiedad: ida y vuelta da el mismo grupo en orden canónico', () => {
    fc.assert(
      fc.property(groupArb({ splits: [...ALL_SPLITS] }), (group) => {
        expect(fromSharedDoc(group.id, toSharedDoc(group))).toEqual(
          canonicalOrder(group)
        );
      })
    );
  });

  it('un grupo grande cabe holgado bajo el límite de 1 MiB', () => {
    const memberNames = [
      'Ana',
      'Beto',
      'Carla',
      'Dani',
      'Eli',
      'Fran',
      'Gabi',
      'Hugo',
    ];
    const group = makeGroup({
      members: memberNames,
      expenses: Array.from({ length: 2000 }, (_, i) => ({
        id: `expense-id-${String(i).padStart(10, '0')}`,
        description: `Supermercado y cosas del viaje número ${i}`,
        amount: 123_456 + i,
        payer: memberNames[i % 8]!,
        among: memberNames,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
      })),
    });
    const bytes = new TextEncoder().encode(
      JSON.stringify(toSharedDoc(group))
    ).length;
    expect(bytes).toBeLessThan(900 * 1024);
  });
});

describe('diffGroup', () => {
  it('sin cambios no hay parches', () => {
    expect(diffGroup(base(), base())).toEqual([]);
  });

  it('agregar un gasto es un solo parche en su id', () => {
    const prev = base();
    const next = unwrap(
      addExpense(prev, {
        id: 'nuevo',
        description: 'Pan',
        amount: 900,
        payerId: 'Carla',
        split: { type: 'equal', participantIds: ['Ana', 'Carla'] },
        date: '2026-01-01',
        createdAt: NOW,
      })
    );
    expect(diffGroup(prev, next)).toEqual([
      { op: 'set', path: ['expenses', 'nuevo'], value: next.expenses[2] },
    ]);
  });

  it('editar un gasto reemplaza solo ese gasto y sube su revisión', () => {
    const prev = base();
    const { id, createdAt, revision, ...fields } = prev.expenses[0]!;
    void createdAt;
    void revision;
    const next = unwrap(
      updateExpense(prev, id, { ...fields, description: 'Asado' })
    );
    const patches = diffGroup(prev, next);
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({
      op: 'set',
      path: ['expenses', 'e1'],
      value: { description: 'Asado', revision: 1 },
    });
  });

  it('borrar un gasto o un pago es un parche delete', () => {
    const prev = base();
    expect(diffGroup(prev, unwrap(removeExpense(prev, 'e2')))).toEqual([
      { op: 'delete', path: ['expenses', 'e2'] },
    ]);
  });

  it('renombrar el grupo cambia solo el nombre', () => {
    const prev = base();
    expect(diffGroup(prev, unwrap(renameGroup(prev, 'Viaje')))).toEqual([
      { op: 'set', path: ['name'], value: 'Viaje' },
    ]);
  });

  it('eliminar un miembro toca la lista de miembros y cada gasto o pago afectado', () => {
    const prev = base();
    const next = unwrap(removeMember(prev, 'Carla', { type: 'redistribute' }));
    const paths = diffGroup(prev, next).map((p) => p.path.join('/'));
    expect(paths).toEqual([
      'members',
      'expenses/e1',
      'expenses/e2',
      'payments/p1',
    ]);
    expect(next.expenses.every((e) => e.revision === 1)).toBe(true);
  });

  it('propiedad: aplicar el diff sobre el documento anterior da el nuevo', () => {
    fc.assert(
      fc.property(
        groupArb({ splits: [...ALL_SPLITS] }),
        groupArb({ splits: [...ALL_SPLITS] }),
        (prev, next) => {
          const patched = applySharedDocPatches(
            toSharedDoc(prev),
            diffGroup(prev, next)
          );
          expect(patched).toEqual(toSharedDoc(next));
        }
      )
    );
  });

  it('propiedad: el grupo reconstruido desde los parches da los mismos saldos', () => {
    fc.assert(
      fc.property(groupArb({ minMembers: 2 }), (prev) => {
        const next = unwrap(
          addPayment(prev, {
            id: 'pago-nuevo',
            fromId: prev.members[0]!.id,
            toId: prev.members[1]!.id,
            amount: 1,
            date: '2026-01-01',
            createdAt: NOW,
          })
        );
        const rebuilt = fromSharedDoc(
          prev.id,
          applySharedDocPatches(toSharedDoc(prev), diffGroup(prev, next))
        );
        expect(computeBalances(rebuilt)).toEqual(computeBalances(next));
      })
    );
  });
});
