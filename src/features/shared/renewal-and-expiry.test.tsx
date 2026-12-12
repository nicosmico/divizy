import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
} from '@/data/shared';
import { makeGroup } from '@/domain/test-utils/fixtures';
import { RENEWAL_KEY, renewalDue } from '@/features/groups/data';
import { renderWithProviders } from '@/test/render-with-providers';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

const group = makeGroup({ members: ['Ana', 'Beto'], name: 'Viaje al sur' });

beforeEach(() => localStorage.removeItem(RENEWAL_KEY));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(RENEWAL_KEY);
});

describe('renewalDue', () => {
  it.each([
    [undefined, true],
    ['2026-12-11', true],
    ['2026-12-12', false],
  ])('último día %s → %s', (last, expected) => {
    // Noon UTC is the same local day in Chile and in UTC.
    expect(renewalDue(last, '2026-12-12T15:00:00.000Z')).toBe(expected);
  });
});

describe('Renovar al abrir', () => {
  it('renueva una vez al día por teléfono, con el reloj inyectado', async () => {
    const backend = new InMemorySharedBackend();
    const { links } = await backend.phone('ana').create(group);
    const phone = backend.phone('me');
    const ref = await phone.join(links.editCode);
    let now = '2026-12-12T15:00:00.000Z';
    const open = () =>
      renderWithProviders(undefined, {
        route: '/groups/g1/expenses',
        sharedGateway: phone,
        sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
        viewers: { 'group:g1': { none: true } },
        now: () => now,
      });

    const first = open();
    await screen.findByRole('heading', { name: 'Viaje al sur' });
    await waitFor(() =>
      expect(backend.groups.get('g1')!.renewals).toEqual(['me'])
    );
    first.unmount();

    const again = open();
    await screen.findByRole('heading', { name: 'Viaje al sur' });
    expect(backend.groups.get('g1')!.renewals).toEqual(['me']);
    again.unmount();

    now = '2026-12-13T15:00:00.000Z';
    open();
    await screen.findByRole('heading', { name: 'Viaje al sur' });
    await waitFor(() =>
      expect(backend.groups.get('g1')!.renewals).toEqual(['me', 'me'])
    );
  });
});

describe('Un grupo compartido que se borró', () => {
  it('Mis grupos lo explica y deja quitarlo de la lista', async () => {
    const backend = new InMemorySharedBackend();
    const { links } = await backend.phone('ana').create(group);
    const phone = backend.phone('me');
    const ref = await phone.join(links.editCode);
    // The monthly cleanup deleted it.
    backend.groups.delete('g1');
    const sharedRefRepository = new InMemorySharedGroupRefRepository([ref]);
    const { user } = renderWithProviders(undefined, {
      route: '/',
      sharedGateway: phone,
      sharedRefRepository,
    });

    expect(
      await screen.findByText(
        'Este grupo se borró porque nadie lo abrió en 12 meses.'
      )
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Quitar' }));
    await waitFor(async () =>
      expect(await sharedRefRepository.list()).toEqual([])
    );
    await waitFor(() =>
      expect(
        screen.queryByText(
          'Este grupo se borró porque nadie lo abrió en 12 meses.'
        )
      ).toBeNull()
    );
  });
});
