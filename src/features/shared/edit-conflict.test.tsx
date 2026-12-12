import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
} from '@/data/shared';
import { removeExpense, updateExpense } from '@/domain';
import { makeGroup } from '@/domain/test-utils/fixtures';
import { renderWithProviders } from '@/test/render-with-providers';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

const CHANGED =
  'Alguien cambió este gasto mientras lo editabas y tu edición no se guardó. Ya ves su versión: vuelve a hacer tus cambios.';

const group = makeGroup({
  members: ['Ana', 'Beto'],
  expenses: [
    { amount: 3000, payer: 'Ana', among: ['Ana', 'Beto'], description: 'Pan' },
  ],
  name: 'Viaje al sur',
});

async function setup() {
  const backend = new InMemorySharedBackend();
  const ana = backend.phone('ana');
  const { links } = await ana.create(group);
  const phone = backend.phone('me');
  const ref = await phone.join(links.editCode);
  const result = renderWithProviders(undefined, {
    route: '/groups/g1/expenses',
    sharedGateway: phone,
    sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
    viewers: { 'group:g1': { none: true } },
  });
  await result.user.click(await screen.findByRole('button', { name: /Pan/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Editar gasto' });
  return { backend, ana, dialog, ...result };
}

/** Ana renames the expense from her phone. */
async function anaRenames(
  ana: ReturnType<InMemorySharedBackend['phone']>,
  description: string
) {
  await act(() =>
    ana.transact('g1', (g) => {
      const e = g.expenses[0]!;
      const result = updateExpense(g, e.id, {
        description,
        amount: e.amount,
        payerId: e.payerId,
        split: e.split,
        date: e.date,
      });
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    })
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Editar el mismo gasto a la vez', () => {
  it('si otro guarda primero, el formulario se recarga con su versión y avisa sin tocar Guardar', async () => {
    const { ana, dialog, user } = await setup();
    const description = within(dialog).getByLabelText('Descripción');
    await user.clear(description);
    await user.type(description, 'Pan amasado');

    await anaRenames(ana, 'Pan de Ana');

    expect(await within(dialog).findByText(CHANGED)).toBeVisible();
    await waitFor(() => expect(description).toHaveValue('Pan de Ana'));
  });

  it('tras el aviso, Guardar queda deshabilitado hasta que vuelvas a cambiar algo', async () => {
    const { ana, dialog, user } = await setup();
    const description = within(dialog).getByLabelText('Descripción');
    await user.clear(description);
    await user.type(description, 'Pan amasado');

    await anaRenames(ana, 'Pan de Ana');

    await within(dialog).findByText(CHANGED);
    const save = within(dialog).getByRole('button', { name: 'Guardar' });
    await waitFor(() => expect(save).toBeDisabled());

    await user.type(description, ' y queso');
    expect(save).toBeEnabled();

    await user.clear(description);
    await user.type(description, 'Pan de Ana');
    expect(save).toBeDisabled();
  });

  it('si el otro guarda justo antes, la transacción no escribe y gana el primero', async () => {
    const { backend, ana, dialog, user } = await setup();
    const description = within(dialog).getByLabelText('Descripción');
    await user.clear(description);
    await user.type(description, 'Pan amasado');
    // Ana's write lands on the server, but this phone has not seen it yet.
    backend.groups.get('g1')!.doc.expenses.e1!.revision = 1;
    backend.groups.get('g1')!.doc.expenses.e1!.description = 'Pan de Ana';

    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(backend.groups.get('g1')!.doc.expenses.e1!.description).toBe(
      'Pan de Ana'
    );
    await anaRenames(ana, 'Pan de Ana 2');
    expect(await within(dialog).findByText(CHANGED)).toBeVisible();
  });

  it('guardar sin que nadie más cambie nada no avisa', async () => {
    const { backend, dialog, user } = await setup();
    const description = within(dialog).getByLabelText('Descripción');
    await user.clear(description);
    await user.type(description, 'Pan amasado');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Editar gasto' })).toBeNull()
    );
    expect(backend.groups.get('g1')!.doc.expenses.e1!.description).toBe(
      'Pan amasado'
    );
    expect(screen.queryByText(CHANGED)).toBeNull();
  });

  it('eliminar un gasto que otro acaba de editar no lo borra', async () => {
    const { backend, dialog, user } = await setup();
    backend.groups.get('g1')!.doc.expenses.e1!.revision = 1;

    await user.click(
      within(dialog).getByRole('button', { name: 'Eliminar gasto' })
    );
    expect(backend.groups.get('g1')!.doc.expenses.e1).toBeDefined();
  });

  it('si otro lo elimina, avisa y no deja guardar', async () => {
    const { ana, dialog } = await setup();
    await act(() =>
      ana.transact('g1', (g) => {
        const result = removeExpense(g, 'e1');
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      })
    );
    expect(
      await within(dialog).findByText(
        'Alguien eliminó este gasto mientras lo editabas.'
      )
    ).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: 'Guardar' })
    ).toBeDisabled();
  });
});
