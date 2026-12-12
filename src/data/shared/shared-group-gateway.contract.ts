import { nanoid } from 'nanoid';
import { describe, expect, it, vi } from 'vitest';

import {
  addExpense,
  canonicalOrder,
  revisionOf,
  updateExpense,
  type Group,
  type GroupId,
} from '@/domain';
import { makeExpense, makeGroup } from '@/domain/test-utils/fixtures';
import {
  SharedGroupError,
  type SharedGroupGateway,
  type SharedGroupSnapshot,
} from './shared-group-gateway';

/** One phone: its gateway and a switch for its connection. */
export interface ContractPhone {
  gateway: SharedGroupGateway;
  setOnline(online: boolean): Promise<void>;
}

/** A fresh, empty backend; `phone()` returns a new anonymous identity on it. */
export interface ContractBackend {
  phone(): ContractPhone | Promise<ContractPhone>;
}

const T0 = '2026-12-11T10:00:00.000Z';
const T1 = '2026-12-11T11:00:00.000Z';

function localGroup(id = 'g1'): Group {
  return {
    ...makeGroup({
      members: ['Ana', 'Beto', 'Caro'],
      expenses: [
        { amount: 3000, payer: 'Ana', among: ['Ana', 'Beto', 'Caro'] },
      ],
      name: 'Viaje al sur',
    }),
    createdAt: T0,
    updatedAt: T0,
    id,
  };
}

function unwrap<T>(result: { ok: true; value: T } | { ok: false }): T {
  if (!result.ok) throw new Error('domain operation failed');
  return result.value;
}

function newExpense(id: string, amount: number, createdAt = T1) {
  return makeExpense({
    id,
    amount,
    payer: 'Beto',
    among: ['Ana', 'Beto'],
    createdAt,
  });
}

/** Follows a group and exposes the latest snapshot and error. */
function follow(gateway: SharedGroupGateway, groupId: GroupId) {
  const state: {
    snapshot?: SharedGroupSnapshot;
    error?: SharedGroupError;
  } = {};
  const stop = gateway.subscribe(
    groupId,
    (snapshot) => {
      state.snapshot = snapshot;
    },
    (error) => {
      state.error = error;
    }
  );
  return { state, stop };
}

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(SharedGroupError);
  await expect(promise).rejects.toMatchObject({ code });
}

/**
 * Behaviour every `SharedGroupGateway` must have: in memory and on Firestore
 * (with the emulator and the real rules).
 */
export function describeSharedGroupGatewayContract(
  name: string,
  backend: () => ContractBackend | Promise<ContractBackend>
) {
  describe(`contrato de SharedGroupGateway: ${name}`, () => {
    async function setup() {
      const b = await backend();
      const ana = await b.phone();
      const group = localGroup(nanoid());
      const { ref, links } = await ana.gateway.create(group);
      return { b, ana, ref, links, group, groupId: ref.groupId };
    }

    it('crear sube el grupo y quien lo crea entra con el link para editar', async () => {
      const { ana, ref, links, group, groupId } = await setup();
      expect(groupId).toBe(group.id);
      expect(ref.role).toBe('edit');
      expect(ref.code).toBe(links.editCode);
      expect(links.editCode).toMatch(/^[A-Za-z0-9_-]{16}$/);
      expect(links.viewCode).toMatch(/^[A-Za-z0-9_-]{16}$/);
      expect(links.editCode).not.toBe(links.viewCode);
      expect(await ana.gateway.getLinks(groupId)).toEqual(links);

      const { state, stop } = follow(ana.gateway, groupId);
      await vi.waitFor(() => expect(state.snapshot).toBeDefined());
      expect(state.snapshot!.group).toEqual(canonicalOrder(group));
      stop();
    });

    it('entrar con cada link da su rol, y entrar de nuevo no cambia nada', async () => {
      const { b, links, groupId } = await setup();
      const beto = await b.phone();
      const caro = await b.phone();
      expect(await beto.gateway.join(links.editCode)).toEqual({
        groupId,
        code: links.editCode,
        role: 'edit',
      });
      expect(await caro.gateway.join(links.viewCode)).toEqual({
        groupId,
        code: links.viewCode,
        role: 'view',
      });
      expect(await caro.gateway.join(links.viewCode)).toMatchObject({
        role: 'view',
      });
    });

    it('un código que no existe da not-found', async () => {
      const { b } = await setup();
      const beto = await b.phone();
      await expectCode(beto.gateway.join('NoExiste00000000'), 'not-found');
    });

    it('sin entrar, seguir el grupo da permission-denied', async () => {
      const { b, groupId } = await setup();
      const beto = await b.phone();
      const { state, stop } = follow(beto.gateway, groupId);
      await vi.waitFor(() =>
        expect(state.error?.code).toBe('permission-denied')
      );
      expect(state.snapshot).toBeUndefined();
      stop();
    });

    it('lo que edita uno lo ven los demás en tiempo real', async () => {
      const { b, ana, links, groupId } = await setup();
      const caro = await b.phone();
      await caro.gateway.join(links.viewCode);
      const { state, stop } = follow(caro.gateway, groupId);
      await vi.waitFor(() => expect(state.snapshot).toBeDefined());

      const result = await ana.gateway.transact(groupId, (g) =>
        unwrap(addExpense(g, newExpense('e2', 5000)))
      );
      expect(result.ok).toBe(true);
      await vi.waitFor(() =>
        expect(state.snapshot!.group.expenses.map((e) => e.id)).toEqual([
          'e1',
          'e2',
        ])
      );
      stop();
    });

    it('quien solo mira no puede editar, ver los códigos ni agregar', async () => {
      const { b, links, groupId } = await setup();
      const caro = await b.phone();
      await caro.gateway.join(links.viewCode);
      await expectCode(
        caro.gateway.transact(groupId, (g) => ({ ...g, name: 'Otro' })),
        'permission-denied'
      );
      await expectCode(caro.gateway.getLinks(groupId), 'permission-denied');
      await expectCode(
        caro.gateway.rotateLink(groupId, 'view'),
        'permission-denied'
      );
      await expectCode(
        caro.gateway.addOffline(groupId, {
          kind: 'expense',
          expense: newExpense('e9', 100),
        }),
        'permission-denied'
      );
    });

    it('quien solo mira y abre el link para editar pasa a editar', async () => {
      const { b, links, groupId } = await setup();
      const caro = await b.phone();
      await caro.gateway.join(links.viewCode);
      expect(await caro.gateway.join(links.editCode)).toMatchObject({
        role: 'edit',
      });
      const result = await caro.gateway.transact(groupId, (g) => ({
        ...g,
        name: 'Viaje al norte',
      }));
      expect(result.ok).toBe(true);
    });

    it('quien edita y abre el link para ver sigue editando', async () => {
      const { b, links } = await setup();
      const beto = await b.phone();
      await beto.gateway.join(links.editCode);
      expect(await beto.gateway.join(links.viewCode)).toMatchObject({
        role: 'edit',
        code: links.editCode,
      });
    });

    it('el guard ve la última versión: si el gasto cambió, no se escribe nada', async () => {
      const { b, ana, links, groupId } = await setup();
      const beto = await b.phone();
      await beto.gateway.join(links.editCode);

      // Both open the form on revision 0.
      const opened = 0;
      const edit = (amount: number) => (g: Group) =>
        unwrap(
          updateExpense(g, 'e1', {
            description: 'Pan',
            amount,
            payerId: 'Ana',
            split: { type: 'equal', participantIds: ['Ana', 'Beto'] },
            date: '2026-12-11',
          })
        );
      const guard = (g: Group) =>
        revisionOf(g.expenses.find((e) => e.id === 'e1')!) === opened;

      const first = await ana.gateway.transact(groupId, edit(4000), { guard });
      expect(first.ok).toBe(true);
      const second = await beto.gateway.transact(groupId, edit(9000), {
        guard,
      });
      expect(second).toMatchObject({ ok: false, reason: 'conflict' });
      if (!second.ok) {
        expect(second.current.expenses[0]).toMatchObject({
          amount: 4000,
          revision: 1,
        });
      }
    });

    it('dos que agregan a la vez no se pisan', async () => {
      const { b, ana, links, groupId } = await setup();
      const beto = await b.phone();
      await beto.gateway.join(links.editCode);
      await Promise.all([
        ana.gateway.transact(groupId, (g) =>
          unwrap(addExpense(g, newExpense('e2', 1000)))
        ),
        beto.gateway.transact(groupId, (g) =>
          unwrap(addExpense(g, newExpense('e3', 2000)))
        ),
        beto.gateway.addOffline(groupId, {
          kind: 'expense',
          expense: newExpense('e4', 3000),
        }),
      ]);
      const { state, stop } = follow(ana.gateway, groupId);
      await vi.waitFor(() =>
        expect(state.snapshot?.group.expenses.map((e) => e.id).sort()).toEqual([
          'e1',
          'e2',
          'e3',
          'e4',
        ])
      );
      stop();
    });

    it('sin conexión: agregar queda pendiente en este teléfono y se sube al volver', async () => {
      const { b, ana, links, groupId } = await setup();
      const beto = await b.phone();
      await beto.gateway.join(links.editCode);
      const betoView = follow(beto.gateway, groupId);
      const anaView = follow(ana.gateway, groupId);
      await vi.waitFor(() => expect(betoView.state.snapshot).toBeDefined());

      await beto.setOnline(false);
      const synced = beto.gateway.addOffline(groupId, {
        kind: 'payment',
        payment: {
          id: 'p1',
          fromId: 'Beto',
          toId: 'Ana',
          amount: 1000,
          date: '2026-12-11',
          createdAt: T1,
        },
      });
      await vi.waitFor(() =>
        expect(betoView.state.snapshot).toMatchObject({
          hasPendingWrites: true,
          group: { payments: [{ id: 'p1' }] },
        })
      );
      await beto.setOnline(true);
      await synced;
      await vi.waitFor(() =>
        expect(anaView.state.snapshot?.group.payments).toMatchObject([
          { id: 'p1' },
        ])
      );
      await vi.waitFor(() =>
        expect(betoView.state.snapshot?.hasPendingWrites).toBe(false)
      );
      betoView.stop();
      anaView.stop();
    });

    it('cambiar el link para editar: el código viejo ya no sirve y los de adentro siguen', async () => {
      const { b, ana, links, groupId } = await setup();
      const beto = await b.phone();
      await beto.gateway.join(links.editCode);

      const rotated = await ana.gateway.rotateLink(groupId, 'edit', {
        at: T1,
        viewerMemberId: 'Ana',
        kind: 'links_rotated',
        summary: 'cambió el link para editar',
      });
      expect(await ana.gateway.listChanges(groupId)).toMatchObject([
        { summary: 'cambió el link para editar' },
      ]);
      expect(rotated.viewCode).toBe(links.viewCode);
      expect(rotated.editCode).not.toBe(links.editCode);
      expect(await ana.gateway.getLinks(groupId)).toEqual(rotated);

      const dani = await b.phone();
      await expectCode(dani.gateway.join(links.editCode), 'not-found');
      expect(await dani.gateway.join(rotated.editCode)).toMatchObject({
        role: 'edit',
      });
      const result = await beto.gateway.transact(groupId, (g) => ({
        ...g,
        name: 'Sigo adentro',
      }));
      expect(result.ok).toBe(true);
    });

    it('salir quita solo a este teléfono', async () => {
      const { b, ana, links, groupId } = await setup();
      const beto = await b.phone();
      await beto.gateway.join(links.editCode);
      await beto.gateway.leave(groupId);
      await expectCode(
        beto.gateway.transact(groupId, (g) => g),
        'permission-denied'
      );
      const { state, stop } = follow(ana.gateway, groupId);
      await vi.waitFor(() => expect(state.snapshot).toBeDefined());
      stop();
      expect(await beto.gateway.join(links.viewCode)).toMatchObject({
        role: 'view',
      });
    });

    it('el historial guarda los cambios junto con la edición, del más nuevo al más viejo', async () => {
      const { b, ana, links, groupId } = await setup();
      await ana.gateway.transact(groupId, (g) => ({ ...g, name: 'Uno' }), {
        change: {
          at: T0,
          viewerMemberId: 'Ana',
          kind: 'group.renamed',
          summary: 'Ana cambió el nombre',
        },
      });
      await ana.gateway.transact(
        groupId,
        (g) => unwrap(addExpense(g, newExpense('e2', 1000))),
        {
          change: {
            at: T1,
            viewerMemberId: null,
            kind: 'expense.added',
            summary: 'Se agregó Gasto 1',
          },
        }
      );
      const caro = await b.phone();
      await caro.gateway.join(links.viewCode);
      const changes = await caro.gateway.listChanges(groupId);
      expect(changes).toHaveLength(2);
      expect(changes).toMatchObject([
        {
          at: T1,
          viewerMemberId: null,
          kind: 'expense.added',
          summary: 'Se agregó Gasto 1',
        },
        {
          at: T0,
          viewerMemberId: 'Ana',
          kind: 'group.renamed',
          summary: 'Ana cambió el nombre',
        },
      ]);
      const outsider = await b.phone();
      await expectCode(
        outsider.gateway.listChanges(groupId),
        'permission-denied'
      );
    });

    it('el cambio puede describir lo que hizo la operación y el historial se pagina', async () => {
      const { ana, groupId } = await setup();
      const times = [T0, T1, '2026-12-11T12:00:00.000Z'];
      for (const [i, at] of times.entries()) {
        await ana.gateway.transact(
          groupId,
          (g) => unwrap(addExpense(g, newExpense(`n${i}`, 1000 + i))),
          {
            change: (current, next) => ({
              at,
              viewerMemberId: null,
              kind: 'expense.added',
              summary: `${current.expenses.length} → ${next.expenses.length}`,
            }),
          }
        );
      }
      // Returning null records nothing.
      await ana.gateway.transact(groupId, (g) => ({ ...g, name: 'Dos' }), {
        change: () => null,
      });
      const first = await ana.gateway.listChanges(groupId, { limit: 2 });
      expect(first.map((c) => c.at)).toEqual([times[2], times[1]]);
      const rest = await ana.gateway.listChanges(groupId, {
        limit: 2,
        before: first[1]!.at,
      });
      expect(rest.map((c) => c.at)).toEqual([times[0]]);
      expect(rest[0]!.summary).toMatch(/→/);
    });

    it('crear puede subir el historial previo del grupo local', async () => {
      const b = await backend();
      const ana = await b.phone();
      const group = localGroup(nanoid());
      const history = [
        {
          at: T0,
          viewerMemberId: 'Ana',
          kind: 'group_created',
          summary: 'creó',
        },
        {
          at: T1,
          viewerMemberId: 'Ana',
          kind: 'group_shared',
          summary: 'invitó',
        },
      ];
      const { ref } = await ana.gateway.create(group, history);

      const changes = await ana.gateway.listChanges(ref.groupId);
      expect(changes).toMatchObject([
        {
          at: T1,
          viewerMemberId: 'Ana',
          kind: 'group_shared',
          summary: 'invitó',
        },
        {
          at: T0,
          viewerMemberId: 'Ana',
          kind: 'group_created',
          summary: 'creó',
        },
      ]);
    });

    it('un alta sin leer guarda su cambio en la misma escritura', async () => {
      const { ana, groupId } = await setup();
      await ana.gateway.addOffline(
        groupId,
        { kind: 'expense', expense: newExpense('o1', 700) },
        {
          at: T1,
          viewerMemberId: 'Ana',
          kind: 'expense_added',
          summary: 'agregó',
        }
      );
      const changes = await ana.gateway.listChanges(groupId);
      expect(changes).toMatchObject([{ at: T1, summary: 'agregó' }]);
    });

    it('cualquier miembro renueva la fecha de borrado; alguien de afuera no', async () => {
      const { b, ana, links, groupId } = await setup();
      const caro = await b.phone();
      await caro.gateway.join(links.viewCode);
      await expect(caro.gateway.renew(groupId)).resolves.toBeUndefined();
      await expect(ana.gateway.renew(groupId)).resolves.toBeUndefined();
      const outsider = await b.phone();
      await expectCode(outsider.gateway.renew(groupId), 'permission-denied');
    });
  });
}
