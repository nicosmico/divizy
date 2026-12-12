import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
} from '@/data/shared';
import { removeMember } from '@/domain';
import { makeGroup } from '@/domain/test-utils/fixtures';
import {
  renderWithProviders,
  type RenderWithProvidersResult,
} from '@/test/render-with-providers';
import { ADD_WAIT_MS } from '@/features/groups/data';
import { OFFLINE_NOTICE } from './SharedStatusNotices';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

type User = RenderWithProvidersResult['user'];

const group = makeGroup({
  members: ['Ana', 'Beto', 'Carla'],
  expenses: [{ amount: 3000, payer: 'Ana', among: ['Ana', 'Beto'] }],
  name: 'Viaje al sur',
});

async function setup() {
  const backend = new InMemorySharedBackend();
  const { links } = await backend.phone('ana').create(group);
  const phone = backend.phone('me');
  const ref = await phone.join(links.editCode);
  const result = renderWithProviders(undefined, {
    route: '/groups/g1/expenses',
    sharedGateway: phone,
    sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
    viewers: { 'group:g1': { none: true } },
    newId: () => 'nuevo',
  });
  await screen.findByRole('heading', { name: 'Viaje al sur' });
  return { backend, phone, ...result };
}

async function addExpense(user: User, description: string) {
  await user.click(
    await screen.findByRole('button', { name: /Agregar gasto/ })
  );
  const dialog = await screen.findByRole('dialog', { name: 'Nuevo gasto' });
  await user.type(within(dialog).getByLabelText('Descripción'), description);
  await user.type(within(dialog).getByLabelText('Monto'), '9000');
  await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Grupo compartido sin conexión', () => {
  it('avisa, deja agregar un gasto marcado como pendiente y lo sube al volver la señal', async () => {
    const { backend, phone, user } = await setup();

    act(() => phone.setOnline(false));
    expect(await screen.findByText(OFFLINE_NOTICE)).toBeVisible();

    await addExpense(user, 'Pizza');
    expect(await screen.findByText('Pizza')).toBeVisible();
    expect(
      screen.getByRole('img', { name: 'Pendiente de subir' })
    ).toBeVisible();
    expect(backend.groups.get('g1')?.doc.expenses.nuevo).toBeUndefined();

    act(() => phone.setOnline(true));
    await waitFor(() =>
      expect(screen.queryByText(OFFLINE_NOTICE)).not.toBeInTheDocument()
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('img', { name: 'Pendiente de subir' })
      ).not.toBeInTheDocument()
    );
    expect(backend.groups.get('g1')?.doc.expenses.nuevo).toMatchObject({
      description: 'Pizza',
      amount: 9000,
    });
  });

  it('editar un gasto y las opciones del grupo quedan deshabilitadas', async () => {
    const { phone, user } = await setup();
    act(() => phone.setOnline(false));
    await screen.findByText(OFFLINE_NOTICE);

    await user.click(await screen.findByRole('button', { name: /Gasto 1/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar gasto' });
    expect(
      within(dialog).getByRole('button', { name: 'Guardar' })
    ).toBeDisabled();
    expect(
      within(dialog).getByRole('button', { name: 'Eliminar gasto' })
    ).toBeDisabled();
    expect(
      within(dialog).getByText('Necesitas conexión para editar.')
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await user.click(
      screen.getByRole('button', { name: 'Opciones del grupo' })
    );
    expect(
      await screen.findByRole('menuitem', { name: /Editar grupo/ })
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('un pendiente que ya no cabe en el grupo se avisa y se puede revisar', async () => {
    const { backend, phone, user } = await setup();
    act(() => phone.setOnline(false));
    await screen.findByText(OFFLINE_NOTICE);
    await addExpense(user, 'Pizza'); // among everyone, Carla included
    await screen.findByText('Pizza');

    // Meanwhile Ana removes Carla.
    await backend.phone('ana').transact('g1', (g) => {
      const result = removeMember(g, 'Carla', { type: 'none' });
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    });
    act(() => phone.setOnline(true));

    const notice = await screen.findByRole('alert', {
      name: 'Cambios que no se pudieron guardar',
    });
    expect(
      within(notice).getByText('1 gasto no se pudo guardar')
    ).toBeVisible();
    expect(within(notice).getByText(/«Pizza»/)).toBeVisible();
    // Not counted while it does not fit.
    expect(screen.queryByText('Pizza')).toBeNull();

    await user.click(within(notice).getByRole('button', { name: 'Revisar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar gasto' });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('alert', {
          name: 'Cambios que no se pudieron guardar',
        })
      ).not.toBeInTheDocument()
    );
    expect(
      backend.groups.get('g1')?.doc.expenses.nuevo?.split.participantIds
    ).toEqual(['Ana', 'Beto']);
  });

  it('Descartar borra el pendiente que no cabe', async () => {
    const { backend, phone, user } = await setup();
    act(() => phone.setOnline(false));
    await screen.findByText(OFFLINE_NOTICE);
    await addExpense(user, 'Pizza');
    await screen.findByText('Pizza');
    await backend.phone('ana').transact('g1', (g) => {
      const result = removeMember(g, 'Carla', { type: 'none' });
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    });
    act(() => phone.setOnline(true));

    const notice = await screen.findByRole('alert', {
      name: 'Cambios que no se pudieron guardar',
    });
    await user.click(within(notice).getByRole('button', { name: 'Descartar' }));
    await waitFor(() =>
      expect(backend.groups.get('g1')?.doc.expenses.nuevo).toBeUndefined()
    );
    expect(
      screen.queryByRole('alert', {
        name: 'Cambios que no se pudieron guardar',
      })
    ).not.toBeInTheDocument();
  });

  it('si la señal se corta con el formulario abierto y la app aún no lo nota, Guardar no se queda pegado', async () => {
    const { phone, user } = await setup();
    // The connection dropped but nothing has noticed yet: a transaction
    // would wait for the server forever.
    vi.spyOn(phone, 'transact').mockReturnValue(new Promise(() => {}));

    await addExpense(user, 'Pizza');

    await waitFor(
      () =>
        expect(
          screen.queryByRole('dialog', { name: 'Nuevo gasto' })
        ).not.toBeInTheDocument(),
      { timeout: ADD_WAIT_MS + 2000 }
    );
    expect(await screen.findByText('Pizza')).toBeVisible();
  });

  it('si el teléfono ya sabe que no hay señal, agrega como pendiente al tiro', async () => {
    const { phone, user } = await setup();
    const transact = vi.spyOn(phone, 'transact');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await addExpense(user, 'Pizza');

    expect(await screen.findByText('Pizza')).toBeVisible();
    expect(transact).not.toHaveBeenCalled();
  });
});
