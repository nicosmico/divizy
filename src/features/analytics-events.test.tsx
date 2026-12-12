import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeGroup } from '@/domain/test-utils/fixtures';
import { track } from '@/lib/analytics';
import { renderWithProviders } from '@/test/render-with-providers';
import { InMemorySharedBackend } from '@/data/shared';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(track).mockReset();
});

const debts = () =>
  makeGroup({
    name: 'Casa de Marcelo',
    recordPayments: true,
    members: ['Ana', 'Beto', 'Carla'],
    expenses: [
      {
        id: 'e1',
        description: 'Supermercado',
        amount: 10000,
        payer: 'Ana',
        among: ['Ana', 'Beto', 'Carla'],
      },
    ],
  });

/** Everything that was sent, as text: names, amounts and descriptions must not be in it. */
function sentText() {
  return JSON.stringify(vi.mocked(track).mock.calls);
}

describe('eventos de medición en la app', () => {
  it('crear un grupo mide group_created con la moneda y la cantidad de miembros', async () => {
    const { user } = renderWithProviders(undefined, { route: '/groups/new' });
    await user.type(await screen.findByLabelText('Nombre del grupo'), 'Asado');
    await user.type(screen.getByLabelText('Miembros'), 'Ana{Enter}');
    await user.type(screen.getByLabelText('Miembros'), 'Beto{Enter}');
    await user.click(screen.getByRole('button', { name: 'Crear grupo' }));
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith('group_created', {
        currency: 'CLP',
        member_count: 2,
      })
    );
    expect(sentText()).not.toMatch(/Asado|Ana|Beto/);
  });

  it('agregar un gasto mide expense_added sin monto ni descripción', async () => {
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/expenses',
      groups: [makeGroup({ members: ['Ana', 'Beto', 'Caro'] })],
    });
    await user.click(
      await screen.findByRole('button', { name: /Agregar gasto/ })
    );
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo gasto' });
    await user.type(within(dialog).getByLabelText('Descripción'), 'Asado');
    await user.type(within(dialog).getByLabelText('Monto'), '12345');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await screen.findByText('Gasto agregado');
    expect(track).toHaveBeenCalledWith('expense_added', {
      split_mode: 'equal',
      member_count: 3,
    });
    expect(sentText()).not.toMatch(/Asado|12345|12\.345|Ana/);
  });

  it('registrar un pago mide payment_recorded, sin propiedades', async () => {
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/balances',
      groups: [debts()],
    });
    const pay = await screen.findAllByRole('button', {
      name: /^Marcar como pagado: /,
    });
    await user.click(pay[0]);
    await user.click(
      await screen.findByRole('button', { name: 'Sí, registrar pago' })
    );
    await screen.findByText('Pago registrado');
    expect(track).toHaveBeenCalledWith('payment_recorded');
    expect(sentText()).not.toMatch(/Carla|Ana|Beto/);
  });

  it('hacer una copia editable mide snapshot_copied, sin propiedades', async () => {
    const backend = new InMemorySharedBackend();
    const { links } = await backend.phone('ana').create(debts());
    const { user } = renderWithProviders(undefined, {
      route: `/g/${links.viewCode}`,
      sharedGateway: backend.phone('me'),
      viewers: { 'group:g1': { none: true } },
    });
    await user.click(
      await screen.findByRole('button', { name: 'Hacer una copia editable' })
    );
    await user.click(
      await screen.findByRole('button', { name: 'Hacer copia' })
    );
    await screen.findByText(/Copia creada/);
    expect(track).toHaveBeenCalledWith('snapshot_copied');
    expect(sentText()).not.toMatch(/Casa de Marcelo|Supermercado|Ana/);
  });

  it('copiar el resumen mide summary_shared', async () => {
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/balances',
      groups: [debts()],
    });
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    await user.click(
      await screen.findByRole('button', { name: 'Copiar resumen' })
    );
    await screen.findByText('Resumen copiado');
    expect(vi.mocked(track).mock.calls).toEqual([['summary_shared']]);
  });

  it('si no se puede copiar, no se mide nada', async () => {
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/balances',
      groups: [debts()],
    });
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new Error('denied')
    );
    await user.click(
      await screen.findByRole('button', { name: 'Copiar resumen' })
    );
    await screen.findByRole('dialog', { name: 'Copia el resumen' });
    expect(track).not.toHaveBeenCalledWith('summary_shared');
  });
});
