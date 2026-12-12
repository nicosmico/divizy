import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { groupArb } from './test-utils/arbitraries';
import { makeGroup } from './test-utils/fixtures';
import { getGroupIssues } from './validation';
import {
  partitionValidEntities,
  SALVAGED_GROUP_NAME,
  salvageGroup,
} from './valid-entities';
import type { Group } from './types';

const base = () =>
  makeGroup({
    members: ['Ana', 'Beto'],
    expenses: [
      { amount: 1000, payer: 'Ana', among: ['Ana', 'Beto'] },
      { amount: 500, payer: 'Beto', among: ['Beto'] },
    ],
    payments: [{ from: 'Beto', to: 'Ana', amount: 300 }],
  });

describe('salvageGroup', () => {
  it.each<[string, (g: Group) => Group, (s: Group) => void]>([
    [
      'un nombre roto pasa a «Grupo recuperado»',
      (g) => ({ ...g, name: '' }),
      (s) => expect(s.name).toBe(SALVAGED_GROUP_NAME),
    ],
    [
      'una moneda rota pasa a CLP',
      (g) => ({ ...g, currency: 'XXX' as Group['currency'] }),
      (s) => expect(s.currency).toBe('CLP'),
    ],
    [
      'un miembro repetido se deja fuera',
      (g) => ({ ...g, members: [...g.members, g.members[0]!] }),
      (s) => expect(s.members.map((m) => m.id)).toEqual(['Ana', 'Beto']),
    ],
    [
      'un nombre de miembro repetido deja fuera al segundo y sus gastos',
      (g) => ({
        ...g,
        members: [g.members[0]!, { ...g.members[1]!, name: 'ana' }],
      }),
      (s) => {
        expect(s.members.map((m) => m.id)).toEqual(['Ana']);
        expect(s.expenses).toEqual([]);
        expect(s.payments).toEqual([]);
      },
    ],
    [
      'una cara rota recibe una nueva',
      (g) => ({
        ...g,
        members: [
          { ...g.members[0]!, avatar: { color: 99, seed: '' } },
          g.members[1]!,
        ],
      }),
      (s) => {
        expect(s.members[0]!.avatar.seed).toBe('Ana');
        expect(s.expenses).toHaveLength(2);
      },
    ],
  ])('%s', (_name, corrupt, check) => {
    const broken = corrupt(base());
    expect(partitionValidEntities(broken).ok).toBe(false);
    const salvaged = salvageGroup(broken);
    expect(getGroupIssues(salvaged)).toEqual([]);
    check(salvaged);
  });

  it('un grupo válido queda igual', () => {
    fc.assert(
      fc.property(
        groupArb({ splits: ['equal', 'exact', 'percent', 'shares'] }),
        (group) => {
          expect(salvageGroup(group)).toEqual(group);
        }
      )
    );
  });

  it('cualquier corrupción del nombre, la moneda o los miembros termina en un grupo válido', () => {
    fc.assert(
      fc.property(
        groupArb({ splits: ['equal', 'exact'] }),
        fc.string(),
        fc.string(),
        fc.boolean(),
        (group, name, currency, duplicate) => {
          const broken = {
            ...group,
            name,
            currency: currency as Group['currency'],
            members: duplicate
              ? [...group.members, ...group.members]
              : group.members,
          };
          expect(getGroupIssues(salvageGroup(broken))).toEqual([]);
        }
      )
    );
  });
});
