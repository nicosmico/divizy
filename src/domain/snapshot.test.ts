import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeBalances } from './balances';
import {
  createSnapshot,
  getSnapshotIssues,
  snapshotToGroup,
  type Snapshot,
} from './snapshot';
import { groupArb } from './test-utils/arbitraries';
import { makeGroup } from './test-utils/fixtures';
import { suggestTransfers } from './transfers';
import type { Group } from './types';

const TAKEN = '2026-11-24T13:42:10.123Z';

const sample = (): Group => ({
  ...makeGroup({
    name: 'Viaje',
    members: ['Ana', 'Beto', 'Carla'],
    expenses: [
      {
        description: 'Cabaña',
        amount: 90_000,
        payer: 'Carla',
        among: ['Carla', 'Ana', 'Beto'],
        date: '2026-03-10',
        createdAt: '2026-03-10T15:00:00.000Z',
      },
      {
        description: 'Pan',
        amount: 1_001,
        payer: 'Ana',
        among: ['Beto', 'Ana'],
        date: '2026-03-11',
        createdAt: '2026-03-11T09:30:00.000Z',
      },
    ],
    payments: [
      {
        from: 'Beto',
        to: 'Carla',
        amount: 5_000,
        date: '2026-03-12',
        createdAt: '2026-03-12T10:00:00.000Z',
      },
    ],
  }),
  id: 'group-xyz',
});

describe('createSnapshot', () => {
  it('copia el grupo con ids por posición y solo los datos acordados', () => {
    const snapshot = createSnapshot(sample(), TAKEN);
    expect(snapshot.sourceGroupId).toBe('group-xyz');
    expect(snapshot.takenAt).toBe(TAKEN);
    expect(snapshot.name).toBe('Viaje');
    expect(snapshot.members.map((m) => [m.id, m.name])).toEqual([
      ['m0', 'Ana'],
      ['m1', 'Beto'],
      ['m2', 'Carla'],
    ]);
    expect(snapshot.expenses[0]).toMatchObject({
      id: 'e0',
      payerId: 'm2',
      split: { type: 'equal', participantIds: ['m0', 'm1', 'm2'] },
    });
    expect(snapshot.payments[0]).toMatchObject({
      id: 'p0',
      fromId: 'm1',
      toId: 'm2',
    });
    expect(Object.keys(snapshot).sort()).toEqual([
      'currency',
      'expenses',
      'members',
      'name',
      'payments',
      'sourceGroupId',
      'takenAt',
    ]);
  });

  it('conserva el avatar (color y semilla) de cada miembro', () => {
    const group = sample();
    group.members[1].avatar = { color: 5, seed: 'otra-cara' };
    expect(createSnapshot(group, TAKEN).members[1].avatar).toEqual({
      color: 5,
      seed: 'otra-cara',
    });
  });

  it('ordena a los participantes por posición de miembro', () => {
    const snapshot = createSnapshot(sample(), TAKEN);
    expect(snapshot.expenses[1].split.participantIds).toEqual(['m0', 'm1']);
  });

  it('escribe las fechas en forma canónica', () => {
    const group = sample();
    group.expenses[0].createdAt = '2026-03-10T12:00:00-03:00';
    const snapshot = createSnapshot(group, '2026-11-24T10:42:10.123-03:00');
    expect(snapshot.takenAt).toBe(TAKEN);
    expect(snapshot.expenses[0].createdAt).toBe('2026-03-10T15:00:00.000Z');
  });

  it('no altera el grupo original', () => {
    const group = sample();
    const before = structuredClone(group);
    createSnapshot(group, TAKEN);
    expect(group).toEqual(before);
  });
});

describe('snapshotToGroup y registrar pagos (ADR 0014)', () => {
  it('la bandera no viaja en la captura', () => {
    const snapshot = createSnapshot(
      makeGroup({ members: ['A', 'B'], recordPayments: true }),
      TAKEN
    );
    expect(snapshot).not.toHaveProperty('recordPayments');
  });

  it.each([
    ['sin pagos', [], false],
    ['con pagos', [{ from: 'A', to: 'B', amount: 100 }], true],
  ])('una captura %s registra pagos: %s', (_name, payments, expected) => {
    const group = makeGroup({ members: ['A', 'B'], payments });
    expect(snapshotToGroup(createSnapshot(group, TAKEN)).recordPayments).toBe(
      expected
    );
  });
});

describe('snapshotToGroup', () => {
  it('es un grupo válido con el id del grupo de origen', () => {
    const snapshot = createSnapshot(sample(), TAKEN);
    const group = snapshotToGroup(snapshot);
    expect(group.id).toBe('group-xyz');
    expect(group.updatedAt).toBe(TAKEN);
    expect(getSnapshotIssues(snapshot)).toEqual([]);
  });

  it('da los mismos saldos y transferencias que el grupo original', () => {
    const original = sample();
    const copy = snapshotToGroup(createSnapshot(original, TAKEN));
    expect(computeBalances(copy).map((b) => b.balance)).toEqual(
      computeBalances(original).map((b) => b.balance)
    );
    const named = (g: Group) =>
      suggestTransfers(g).map((t) => [
        g.members.find((m) => m.id === t.fromId)?.name,
        g.members.find((m) => m.id === t.toId)?.name,
        t.amount,
      ]);
    expect(named(copy)).toEqual(named(original));
  });
});

describe('getSnapshotIssues', () => {
  const base = () => createSnapshot(sample(), TAKEN);

  it.each<[string, (s: Snapshot) => void]>([
    ['sourceGroupId vacío', (s) => (s.sourceGroupId = '')],
    ['takenAt inválido', (s) => (s.takenAt = 'ayer')],
    ['pagador inexistente', (s) => (s.expenses[0].payerId = 'm9')],
    ['monto inválido', (s) => (s.expenses[0].amount = 0)],
    ['pago a uno mismo', (s) => (s.payments[0].toId = s.payments[0].fromId)],
    ['createdAt inválido de un gasto', (s) => (s.expenses[0].createdAt = 'x')],
    ['createdAt inválido de un pago', (s) => (s.payments[0].createdAt = 'x')],
  ])('detecta %s', (_name, mutate) => {
    const snapshot = base();
    mutate(snapshot);
    expect(getSnapshotIssues(snapshot).length).toBeGreaterThan(0);
  });
});

describe('propiedades de la captura', () => {
  const groupAndTime = fc.record({
    group: groupArb({ maxMembers: 10, maxExpenses: 20, maxPayments: 8 }),
    takenAt: fc
      .integer({ min: Date.parse('2020-01-01'), max: Date.parse('2035-01-01') })
      .map((ms) => new Date(ms).toISOString()),
  });

  it('la captura da los mismos saldos y transferencias que el grupo', () => {
    fc.assert(
      fc.property(groupAndTime, ({ group, takenAt }) => {
        const copy = snapshotToGroup(createSnapshot(group, takenAt));
        expect(computeBalances(copy).map((b) => b.balance)).toEqual(
          computeBalances(group).map((b) => b.balance)
        );
        expect(suggestTransfers(copy).map((t) => t.amount)).toEqual(
          suggestTransfers(group).map((t) => t.amount)
        );
      })
    );
  });

  it('tomar la captura de una captura da el mismo resultado', () => {
    fc.assert(
      fc.property(groupAndTime, ({ group, takenAt }) => {
        const once = createSnapshot(group, takenAt);
        const twice = createSnapshot(snapshotToGroup(once), takenAt);
        expect(twice).toEqual(once);
      })
    );
  });
});
