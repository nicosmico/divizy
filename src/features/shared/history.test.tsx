import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
} from '@/data/shared';
import { makeGroup } from '@/domain/test-utils/fixtures';
import {
  renderWithProviders,
  type RenderWithProvidersResult,
} from '@/test/render-with-providers';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

type User = RenderWithProvidersResult['user'];

const group = makeGroup({
  members: ['Ana', 'Beto'],
  expenses: [
    {
      amount: 10000,
      payer: 'Ana',
      among: ['Ana', 'Beto'],
      description: 'Supermercado',
    },
  ],
  name: 'Viaje al sur',
});

async function setup(viewer: string | null) {
  const backend = new InMemorySharedBackend();
  const ana = backend.phone('ana');
  const { links } = await ana.create(group);
  const phone = backend.phone('me');
  const ref = await phone.join(links.editCode);
  const result = renderWithProviders(undefined, {
    route: '/groups/g1/members',
    sharedGateway: phone,
    sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
    viewers: {
      'group:g1': viewer ? { memberId: viewer } : { none: true },
    },
    newId: () => 'Carla',
  });
  await screen.findByRole('heading', { name: 'Viaje al sur' });
  return { backend, ana, ...result };
}

async function openHistory(user: User) {
  await user.click(screen.getByRole('button', { name: 'Opciones del grupo' }));
  await user.click(
    await screen.findByRole('menuitem', { name: /Historial de cambios/ })
  );
  return screen.findByRole('dialog', { name: 'Historial de cambios' });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Historial de cambios', () => {
  it('cada cambio queda con quien decía ser este teléfono', async () => {
    const { user } = await setup('Ana');
    await user.type(
      await screen.findByRole('textbox', { name: 'Nombre' }),
      'Carla'
    );
    await user.click(screen.getByRole('button', { name: /Agregar/ }));
    await screen.findByText('Miembro agregado');

    const dialog = await openHistory(user);
    const list = await within(dialog).findByRole('list', { name: 'Cambios' });
    expect(within(list).getByText('Ana agregó a Carla')).toBeVisible();
    expect(within(list).getByText('hace un momento')).toBeVisible();
  });

  it('sin Viewer dice «Alguien»', async () => {
    const { user } = await setup(null);
    await user.type(
      await screen.findByRole('textbox', { name: 'Nombre' }),
      'Carla'
    );
    await user.click(screen.getByRole('button', { name: /Agregar/ }));
    await screen.findByText('Miembro agregado');

    const dialog = await openHistory(user);
    expect(
      await within(dialog).findByText('Alguien agregó a Carla')
    ).toBeVisible();
  });

  it('muestra 50 y el resto con «Ver más»', async () => {
    const { ana, user } = await setup('Ana');
    for (let i = 0; i < 51; i++) {
      const minute = String(i).padStart(2, '0');
      await ana.transact('g1', (g) => g, {
        change: {
          at: `2026-12-01T10:${minute}:00.000Z`,
          viewerMemberId: 'Beto',
          kind: 'group_renamed',
          summary: `cambio ${i}`,
        },
      });
    }

    const dialog = await openHistory(user);
    const list = await within(dialog).findByRole('list', { name: 'Cambios' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(50);
    expect(within(list).getByText('Beto cambio 50')).toBeVisible();
    expect(within(list).queryByText('Beto cambio 0')).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: 'Ver más' }));
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem')).toHaveLength(51)
    );
    expect(within(list).getByText('Beto cambio 0')).toBeVisible();
    expect(
      within(dialog).queryByRole('button', { name: 'Ver más' })
    ).toBeNull();
  });
});
