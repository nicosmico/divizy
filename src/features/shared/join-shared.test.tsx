import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
} from '@/data/shared';
import { makeGroup } from '@/domain/test-utils/fixtures';
import { currentPath, renderWithProviders } from '@/test/render-with-providers';
import { FIRST_OPEN_OFFLINE_MESSAGE, LINK_EXPIRED_MESSAGE } from './index';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

const group = makeGroup({
  members: ['Ana', 'Beto'],
  expenses: [{ amount: 3000, payer: 'Ana', among: ['Ana', 'Beto'] }],
  name: 'Viaje al sur',
});

async function sharedGroup() {
  const backend = new InMemorySharedBackend();
  const { links } = await backend.phone('creator').create(group);
  return { backend, links };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('/g/:código', () => {
  it('con el link para editar entra al grupo, guarda la referencia y abre Gastos', async () => {
    const { backend, links } = await sharedGroup();
    const sharedRefRepository = new InMemorySharedGroupRefRepository();
    renderWithProviders(undefined, {
      route: `/g/${links.editCode}`,
      sharedGateway: backend.phone('me'),
      sharedRefRepository,
      viewers: { 'group:g1': { none: true } },
    });

    expect(
      await screen.findByRole('heading', { name: 'Viaje al sur' })
    ).toBeVisible();
    expect(currentPath()).toBe('/groups/g1/expenses');
    expect(await sharedRefRepository.list()).toEqual([
      { groupId: 'g1', code: links.editCode, role: 'edit' },
    ]);
    expect(screen.getByRole('link', { name: 'Miembros' })).toBeVisible();
  });

  it('un link que ya no existe muestra el aviso y no guarda nada', async () => {
    const { backend } = await sharedGroup();
    const sharedRefRepository = new InMemorySharedGroupRefRepository();
    renderWithProviders(undefined, {
      route: '/g/AAAAAAAAAAAAAAAA',
      sharedGateway: backend.phone('me'),
      sharedRefRepository,
    });

    expect(await screen.findByText(LINK_EXPIRED_MESSAGE)).toBeVisible();
    expect(await sharedRefRepository.list()).toEqual([]);
  });

  it('sin conexión la primera vez pide conexión', async () => {
    const { backend, links } = await sharedGroup();
    const phone = backend.phone('me');
    phone.setOnline(false);
    renderWithProviders(undefined, {
      route: `/g/${links.viewCode}`,
      sharedGateway: phone,
    });

    expect(await screen.findByText(FIRST_OPEN_OFFLINE_MESSAGE)).toBeVisible();
  });
});

describe('Solo lectura con el link para ver', () => {
  it('muestra Gastos y Saldos sin controles de edición y ofrece una copia editable', async () => {
    const { backend, links } = await sharedGroup();
    const { user } = renderWithProviders(undefined, {
      route: `/g/${links.viewCode}`,
      sharedGateway: backend.phone('me'),
      viewers: { 'group:g1': { none: true } },
    });

    expect(
      await screen.findByRole('heading', { name: 'Viaje al sur' })
    ).toBeVisible();
    const tabs = screen.getByRole('navigation');
    expect(within(tabs).getByRole('link', { name: 'Gastos' })).toBeVisible();
    expect(within(tabs).getByRole('link', { name: 'Saldos' })).toBeVisible();
    expect(
      within(tabs).queryByRole('link', { name: 'Miembros' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Opciones del grupo' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Agregar gasto/ })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Hacer una copia editable/ })
    ).toBeVisible();

    await user.click(within(tabs).getByRole('link', { name: 'Saldos' }));
    await waitFor(() => expect(currentPath()).toBe('/groups/g1/balances'));
    expect(
      screen.queryByRole('button', { name: /Registrar pago/ })
    ).not.toBeInTheDocument();
  });

  it('Miembros no se abre: vuelve a Gastos', async () => {
    const { backend, links } = await sharedGroup();
    const phone = backend.phone('me');
    await phone.join(links.viewCode);
    const sharedRefRepository = new InMemorySharedGroupRefRepository();
    await sharedRefRepository.set({
      groupId: 'g1',
      code: links.viewCode,
      role: 'view',
    });
    renderWithProviders(undefined, {
      route: '/groups/g1/members',
      sharedGateway: phone,
      sharedRefRepository,
      viewers: { 'group:g1': { none: true } },
    });

    await waitFor(() => expect(currentPath()).toBe('/groups/g1/expenses'));
  });
});

describe('No estoy en la lista, agregarme', () => {
  it('abre Miembros con el nombre listo y deja al nuevo miembro como quien mira', async () => {
    const { backend, links } = await sharedGroup();
    const { user, viewerRepository } = renderWithProviders(undefined, {
      route: `/g/${links.editCode}`,
      sharedGateway: backend.phone('me'),
      newId: () => 'carla',
    });

    const sheet = await screen.findByRole('dialog', { name: '¿Quién eres?' });
    await user.click(
      within(sheet).getByRole('button', {
        name: 'No estoy en la lista, agregarme',
      })
    );
    await waitFor(() => expect(currentPath()).toBe('/groups/g1/members'));
    const name = screen.getByRole('textbox', { name: 'Nombre' });
    await waitFor(() => expect(name).toHaveFocus());

    await user.type(name, 'Carla');
    await user.click(screen.getByRole('button', { name: /Agregar/ }));

    await waitFor(async () =>
      expect(await viewerRepository.get({ kind: 'group', id: 'g1' })).toEqual({
        memberId: 'carla',
      })
    );
  });

  it('no aparece con el link para ver', async () => {
    const { backend, links } = await sharedGroup();
    renderWithProviders(undefined, {
      route: `/g/${links.viewCode}`,
      sharedGateway: backend.phone('me'),
    });

    const sheet = await screen.findByRole('dialog', { name: '¿Quién eres?' });
    expect(
      within(sheet).queryByRole('button', {
        name: 'No estoy en la lista, agregarme',
      })
    ).not.toBeInTheDocument();
  });
});
