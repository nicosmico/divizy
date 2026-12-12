import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
} from '@/data/shared';
import { makeGroup } from '@/domain/test-utils/fixtures';
import {
  currentPath,
  renderWithProviders,
  type RenderWithProvidersResult,
} from '@/test/render-with-providers';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

type User = RenderWithProvidersResult['user'];

const group = makeGroup({ members: ['Ana', 'Beto'], name: 'Viaje al sur' });

async function setup(role: 'edit' | 'view' = 'edit') {
  const backend = new InMemorySharedBackend();
  const ana = backend.phone('ana');
  const { links } = await ana.create(group);
  const phone = backend.phone('me');
  const ref = await phone.join(
    role === 'edit' ? links.editCode : links.viewCode
  );
  const sharedRefRepository = new InMemorySharedGroupRefRepository([ref]);
  const result = renderWithProviders(undefined, {
    route: '/groups/g1/expenses',
    sharedGateway: phone,
    sharedRefRepository,
    viewers: { 'group:g1': { memberId: 'Ana' } },
  });
  await screen.findByRole('heading', { name: 'Viaje al sur' });
  return { ...result, backend, ana, phone, links };
}

async function menu(user: User, item: RegExp) {
  await user.click(screen.getByRole('button', { name: 'Opciones del grupo' }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}

beforeEach(() => {
  Object.defineProperty(navigator, 'share', {
    value: undefined,
    configurable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Salir del grupo', () => {
  it('lo quita de este teléfono y lo deja intacto para los demás', async () => {
    const { backend, sharedRefRepository, user } = await setup();
    await menu(user, /Salir del grupo/);
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(/sigue igual para los demás/)
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: 'Salir del grupo' })
    );

    await waitFor(() => expect(currentPath()).toBe('/'));
    expect(await screen.findByText('Saliste del grupo')).toBeVisible();
    expect(await sharedRefRepository.list()).toEqual([]);
    expect(screen.queryByRole('link', { name: /Viaje al sur/ })).toBeNull();
    const stored = backend.groups.get('g1')!;
    expect(stored.doc.name).toBe('Viaje al sur');
    expect(stored.members.has('me')).toBe(false);
    expect(stored.members.has('ana')).toBe(true);
  });

  it('con el link para ver también se puede salir', async () => {
    const { user } = await setup('view');
    await menu(user, /Salir del grupo/);
    expect(await screen.findByRole('alertdialog')).toBeVisible();
  });

  it('reemplaza a «Eliminar grupo»', async () => {
    const { user } = await setup();
    await user.click(
      screen.getByRole('button', { name: 'Opciones del grupo' })
    );
    await screen.findByRole('menuitem', { name: /Salir del grupo/ });
    expect(
      screen.queryByRole('menuitem', { name: /Eliminar grupo/ })
    ).toBeNull();
  });
});

describe('Cambiar link', () => {
  it('el link viejo deja de servir, se ofrece el nuevo y queda en el historial', async () => {
    const { backend, links, phone, user } = await setup();
    const copied = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);
    await menu(user, /Compartir links/);
    const dialog = await screen.findByRole('dialog', {
      name: 'Links del grupo',
    });
    await user.click(
      await within(dialog).findByRole('button', {
        name: /Cambiar link para editar/,
      })
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(
      within(confirm).getByRole('button', { name: 'Cambiar link' })
    );
    expect(
      await screen.findByText('Cambiaste el link para editar')
    ).toBeVisible();

    const current = await phone.getLinks('g1');
    expect(current.editCode).not.toBe(links.editCode);
    expect(current.viewCode).toBe(links.viewCode);
    expect(backend.invites.has(links.editCode)).toBe(false);

    await user.click(
      within(dialog).getByRole('button', { name: 'Copiar link para editar' })
    );
    expect(copied).toHaveBeenLastCalledWith(
      `${window.location.origin}/g/${current.editCode}`
    );
    expect(await phone.listChanges('g1')).toMatchObject([
      { viewerMemberId: 'Ana', summary: 'cambió el link para editar' },
    ]);
  });
});
