import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
  SharedGroupError,
} from '@/data/shared';
import { makeGroup } from '@/domain/test-utils/fixtures';
import {
  renderWithProviders,
  type RenderWithProvidersResult,
} from '@/test/render-with-providers';
import { CONVERT_FAILED_MESSAGE, INVITE_TO_EDIT_NOTICE } from './index';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

type User = RenderWithProvidersResult['user'];

const group = makeGroup({
  members: ['Ana', 'Beto'],
  expenses: [{ amount: 3000, payer: 'Ana', among: ['Ana', 'Beto'] }],
  name: 'Viaje al sur',
});

beforeEach(() => {
  vi.stubEnv('VITE_SHARED_GROUPS', 'true');
  // Without Web Share the buttons copy: easier to assert.
  Object.defineProperty(navigator, 'share', {
    value: undefined,
    configurable: true,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function openMenuItem(user: User, name: RegExp) {
  await user.click(
    await screen.findByRole('button', { name: 'Opciones del grupo' })
  );
  await user.click(await screen.findByRole('menuitem', { name }));
}

describe('Invitar a editar', () => {
  it('sube el grupo con el mismo id, lo deja como referencia y ofrece los dos links', async () => {
    const backend = new InMemorySharedBackend();
    const phone = backend.phone();
    const { user, repository, sharedRefRepository, viewerRepository } =
      renderWithProviders(undefined, {
        route: '/groups/g1/balances',
        groups: [group],
        viewers: { 'group:g1': { memberId: 'Ana' } },
        sharedGateway: phone,
      });
    const copied = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);

    await openMenuItem(user, /Invitar a editar/);
    const confirm = await screen.findByRole('dialog', {
      name: 'Invitar a editar',
    });
    expect(within(confirm).getByText(INVITE_TO_EDIT_NOTICE)).toBeVisible();
    await user.click(
      within(confirm).getByRole('button', { name: 'Invitar a editar' })
    );

    const done = await screen.findByRole('dialog', {
      name: 'Links del grupo',
    });
    const links = await phone.getLinks('g1');
    await user.click(
      within(done).getByRole('button', { name: 'Copiar link para editar' })
    );
    expect(copied).toHaveBeenLastCalledWith(
      `${window.location.origin}/g/${links.editCode}`
    );
    await user.click(
      within(done).getByRole('button', { name: 'Copiar link para ver' })
    );
    expect(copied).toHaveBeenLastCalledWith(
      `${window.location.origin}/g/${links.viewCode}`
    );

    expect(await repository.get('g1')).toBeNull();
    expect(await sharedRefRepository.list()).toEqual([
      { groupId: 'g1', code: links.editCode, role: 'edit' },
    ]);
    expect(await viewerRepository.get({ kind: 'group', id: 'g1' })).toEqual({
      memberId: 'Ana',
    });
    expect(backend.groups.get('g1')?.doc.name).toBe('Viaje al sur');

    await user.click(within(done).getByRole('button', { name: 'Listo' }));
    expect(
      await screen.findByRole('img', { name: 'Grupo compartido' })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Viaje al sur/ })).toBeVisible();
  });

  it('desde el menú del grupo, al terminar abre «Links del grupo»', async () => {
    const phone = new InMemorySharedBackend().phone();
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/expenses',
      groups: [group],
      sharedGateway: phone,
    });
    await openMenuItem(user, /Invitar a editar/);
    const confirm = await screen.findByRole('dialog', {
      name: 'Invitar a editar',
    });
    await user.click(
      within(confirm).getByRole('button', { name: 'Invitar a editar' })
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Links del grupo',
    });
    expect(
      within(dialog).getByRole('button', { name: 'Copiar link para editar' })
    ).toBeEnabled();
  });

  it('si la subida falla, el grupo sigue local y sin cambios', async () => {
    const phone = new InMemorySharedBackend().phone();
    vi.spyOn(phone, 'create').mockRejectedValue(
      new SharedGroupError('unavailable')
    );
    const { user, repository, sharedRefRepository } = renderWithProviders(
      undefined,
      { route: '/groups/g1/expenses', groups: [group], sharedGateway: phone }
    );

    await openMenuItem(user, /Invitar a editar/);
    const confirm = await screen.findByRole('dialog', {
      name: 'Invitar a editar',
    });
    await user.click(
      within(confirm).getByRole('button', { name: 'Invitar a editar' })
    );

    expect(await screen.findByText(CONVERT_FAILED_MESSAGE)).toBeVisible();
    expect(await repository.get('g1')).toEqual(group);
    expect(await sharedRefRepository.list()).toEqual([]);
  });

  it('sin la bandera no aparece', async () => {
    vi.stubEnv('VITE_SHARED_GROUPS', 'false');
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/balances',
      groups: [group],
    });
    await screen.findByRole('button', { name: /resumen/ });
    expect(
      screen.queryByRole('button', { name: /Invitar a editar/ })
    ).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Opciones del grupo' })
    );
    await screen.findByRole('menuitem', { name: /Editar grupo/ });
    expect(
      screen.queryByRole('menuitem', { name: /Invitar a editar/ })
    ).toBeNull();
  });
});

/** A Shared group already on the backend, and a phone that entered it with `role`. */
async function sharedSetup(role: 'edit' | 'view') {
  const backend = new InMemorySharedBackend();
  const { links } = await backend.phone('ana').create(group);
  const phone = backend.phone('me');
  const ref = await phone.join(
    role === 'edit' ? links.editCode : links.viewCode
  );
  return {
    backend,
    links,
    phone,
    sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
  };
}

describe('Un grupo compartido', () => {
  it('aparece en Mis grupos con el ícono de compartido', async () => {
    const { phone, sharedRefRepository } = await sharedSetup('edit');
    renderWithProviders(undefined, {
      route: '/',
      sharedGateway: phone,
      sharedRefRepository,
    });
    const card = await screen.findByRole('link', { name: /Viaje al sur/ });
    expect(
      within(card).getByRole('img', { name: 'Grupo compartido' })
    ).toBeInTheDocument();
  });

  it('quien edita comparte los links desde el menú, y no puede «Eliminar grupo»', async () => {
    const { phone, links, sharedRefRepository } = await sharedSetup('edit');
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/expenses',
      sharedGateway: phone,
      sharedRefRepository,
      viewers: { 'group:g1': { none: true } },
    });
    const copied = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);
    await user.click(
      await screen.findByRole('button', { name: 'Opciones del grupo' })
    );
    expect(
      screen.queryByRole('menuitem', { name: /Eliminar grupo/ })
    ).toBeNull();
    expect(
      screen.queryByRole('menuitem', { name: /Invitar a editar/ })
    ).toBeNull();
    await user.click(
      await screen.findByRole('menuitem', { name: /Compartir links/ })
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Links del grupo',
    });
    const button = within(dialog).getByRole('button', {
      name: 'Copiar link para ver',
    });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(copied).toHaveBeenLastCalledWith(
      `${window.location.origin}/g/${links.viewCode}`
    );
  });

  it('editarlo pasa por el servidor y se ve en vivo', async () => {
    const { backend, phone, sharedRefRepository } = await sharedSetup('edit');
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/expenses',
      sharedGateway: phone,
      sharedRefRepository,
      viewers: { 'group:g1': { none: true } },
    });
    await openMenuItem(user, /Editar grupo/);
    const dialog = await screen.findByRole('dialog', { name: 'Editar grupo' });
    const name = within(dialog).getByLabelText('Nombre del grupo');
    await user.clear(name);
    await user.type(name, 'Viaje al norte');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(backend.groups.get('g1')?.doc.name).toBe('Viaje al norte')
    );
    expect(
      await screen.findByRole('heading', { name: /Viaje al norte/ })
    ).toBeVisible();

    // Someone else edits it: it shows up without reloading.
    await backend.phone('ana').transact('g1', (g) => ({ ...g, name: 'Sur' }));
    expect(await screen.findByRole('heading', { name: /^Sur/ })).toBeVisible();
  });

  it('sin permiso para editar, la operación avisa y no cambia nada', async () => {
    // The server only lets this phone view, but its saved ref still says edit.
    const { backend, phone, links } = await sharedSetup('view');
    const sharedRefRepository = new InMemorySharedGroupRefRepository([
      { groupId: 'g1', code: links.viewCode, role: 'edit' },
    ]);
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/expenses',
      sharedGateway: phone,
      sharedRefRepository,
      viewers: { 'group:g1': { none: true } },
    });
    await openMenuItem(user, /Editar grupo/);
    const dialog = await screen.findByRole('dialog', { name: 'Editar grupo' });
    const name = within(dialog).getByLabelText('Nombre del grupo');
    await user.clear(name);
    await user.type(name, 'Otro');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('No tienes permiso para editar este grupo.')
    ).toBeVisible();
    expect(backend.groups.get('g1')?.doc.name).toBe('Viaje al sur');
  });

  it('el historial trae lo hecho antes de compartir, a nombre de quien invita', async () => {
    const backend = new InMemorySharedBackend();
    const local = makeGroup({
      members: ['Ana', 'Beto'],
      expenses: [
        {
          description: 'Pan',
          amount: 3000,
          payer: 'Ana',
          among: ['Ana', 'Beto'],
          createdAt: '2026-01-02T12:00:00.000Z',
        },
      ],
      name: 'Viaje al sur',
    });
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/expenses',
      groups: [local],
      viewers: { 'group:g1': { memberId: 'Ana' } },
      sharedGateway: backend.phone(),
    });

    await openMenuItem(user, /Invitar a editar/);
    const confirm = await screen.findByRole('dialog', {
      name: 'Invitar a editar',
    });
    await user.click(
      within(confirm).getByRole('button', { name: 'Invitar a editar' })
    );
    await screen.findByRole('dialog', { name: /compartido|Links/ });
    await user.keyboard('{Escape}');

    await openMenuItem(user, /Historial de cambios/);
    const history = await screen.findByRole('dialog', {
      name: 'Historial de cambios',
    });
    const lines = (await within(history).findAllByRole('listitem')).map(
      (li) => li.textContent
    );
    expect(lines.join('\n')).toMatch(/Ana invitó a editar el grupo/);
    expect(lines.join('\n')).toMatch(/Ana agregó Pan \$3\.000/);
    expect(lines.join('\n')).toMatch(/Ana creó el grupo con Ana y Beto/);
  });
});
