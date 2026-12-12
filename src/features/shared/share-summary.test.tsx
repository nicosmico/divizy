import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

function spyClipboard() {
  return vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);
}

async function openShareDialog(user: User) {
  await user.click(
    await screen.findByRole('button', { name: 'Copiar resumen' })
  );
  return screen.findByRole('dialog', { name: 'Compartir resumen' });
}

async function sharedSetup(role: 'edit' | 'view') {
  const backend = new InMemorySharedBackend();
  const { links } = await backend.phone('ana').create(group);
  const phone = backend.phone('me');
  const ref = await phone.join(
    role === 'edit' ? links.editCode : links.viewCode
  );
  const result = renderWithProviders(undefined, {
    route: '/groups/g1/balances',
    sharedGateway: phone,
    sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
    viewers: { 'group:g1': { none: true } },
  });
  return { backend, links, ...result };
}

describe('Compartir resumen en un grupo propio', () => {
  function localSetup() {
    const backend = new InMemorySharedBackend();
    const result = renderWithProviders(undefined, {
      route: '/groups/g1/balances',
      groups: [group],
      viewers: { 'group:g1': { memberId: 'Ana' } },
      sharedGateway: backend.phone(),
    });
    return { backend, ...result };
  }

  it('pregunta qué podrán hacer con el link, y por defecto solo ver', async () => {
    const { user } = localSetup();
    const dialog = await openShareDialog(user);
    const options = within(dialog).getByRole('radiogroup', {
      name: '¿Qué podrán hacer con el link?',
    });
    expect(
      within(options).getByRole('radio', { name: /Solo ver/ })
    ).toBeChecked();
    expect(
      within(options).getByRole('radio', { name: /Ver y editar/ })
    ).not.toBeChecked();
  });

  it('solo ver también sube el grupo antes: ya no hay links de captura', async () => {
    const { user, backend } = localSetup();
    const copied = spyClipboard();
    const dialog = await openShareDialog(user);

    expect(
      within(dialog).getByText(/El grupo se guardará en internet/)
    ).toBeVisible();
    expect(
      within(dialog).queryByRole('button', { name: 'Copiar resumen' })
    ).toBeNull();
    await user.click(
      within(dialog).getByRole('button', { name: 'Subir grupo' })
    );

    const copy = await within(dialog).findByRole('button', {
      name: 'Copiar resumen',
    });
    const { viewCode } = backend.groups.get('g1')!.links;
    await waitFor(() => expect(copy).toBeEnabled());
    await user.click(copy);
    await waitFor(() =>
      expect(copied).toHaveBeenLastCalledWith(
        expect.stringContaining(
          `Ver el detalle: ${window.location.origin}/g/${viewCode}`
        )
      )
    );
    expect(copied).not.toHaveBeenCalledWith(
      expect.stringContaining('/shared#')
    );
  });

  it('solo ver: después de subirlo, «Copiar link» copia el link para ver', async () => {
    const { user, backend } = localSetup();
    const copied = spyClipboard();
    const dialog = await openShareDialog(user);
    await user.click(
      within(dialog).getByRole('button', { name: 'Subir grupo' })
    );

    const copyLink = await within(dialog).findByRole('button', {
      name: 'Copiar link',
    });
    const { viewCode } = backend.groups.get('g1')!.links;
    await waitFor(() => expect(copyLink).toBeEnabled());
    await user.click(copyLink);

    await waitFor(() =>
      expect(copied).toHaveBeenLastCalledWith(
        `${window.location.origin}/g/${viewCode}`
      )
    );
    expect(await screen.findByText('Link copiado')).toBeVisible();
  });

  it('ver y editar: avisa que el grupo se sube, lo sube y después comparte el link para editar', async () => {
    const { user, backend } = localSetup();
    const copied = spyClipboard();
    const dialog = await openShareDialog(user);

    await user.click(
      within(dialog).getByRole('radio', { name: /Ver y editar/ })
    );
    expect(
      within(dialog).getByText(/El grupo se guardará en internet/)
    ).toBeVisible();
    expect(
      within(dialog).queryByRole('button', { name: 'Copiar resumen' })
    ).toBeNull();
    await user.click(
      within(dialog).getByRole('button', { name: 'Subir grupo' })
    );

    const copy = await within(dialog).findByRole('button', {
      name: 'Copiar resumen',
    });
    expect(backend.groups.has('g1')).toBe(true);
    const { editCode } = backend.groups.get('g1')!.links;
    await user.click(copy);
    await waitFor(() =>
      expect(copied).toHaveBeenLastCalledWith(
        expect.stringContaining(
          `Ver y editar el grupo: ${window.location.origin}/g/${editCode}`
        )
      )
    );
  });

  it('Saldos ya no tiene un botón aparte de «Invitar a editar»', async () => {
    localSetup();
    await screen.findByRole('button', { name: 'Copiar resumen' });
    expect(
      screen.queryByRole('button', { name: /Invitar a editar/ })
    ).toBeNull();
  });

  it('sin la bandera copia el resumen directo, sin link (ya no hay capturas)', async () => {
    vi.stubEnv('VITE_SHARED_GROUPS', 'false');
    const { user } = localSetup();
    const copied = spyClipboard();
    await user.click(
      await screen.findByRole('button', { name: 'Copiar resumen' })
    );
    await waitFor(() => expect(copied).toHaveBeenCalled());
    expect(copied.mock.lastCall?.[0]).toContain('*Viaje al sur*');
    expect(copied.mock.lastCall?.[0]).not.toContain('http');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Compartir resumen en un grupo compartido', () => {
  it('quien edita elige: solo ver lleva el link para ver', async () => {
    const { user, links } = await sharedSetup('edit');
    const copied = spyClipboard();
    const dialog = await openShareDialog(user);

    const copy = within(dialog).getByRole('button', { name: 'Copiar resumen' });
    await waitFor(() => expect(copy).toBeEnabled());
    await user.click(copy);

    await waitFor(() =>
      expect(copied).toHaveBeenLastCalledWith(
        expect.stringContaining(
          `Ver el detalle: ${window.location.origin}/g/${links.viewCode}`
        )
      )
    );
  });

  it('quien edita elige: ver y editar lleva el link para editar, sin volver a subir nada', async () => {
    const { user, links } = await sharedSetup('edit');
    const copied = spyClipboard();
    const dialog = await openShareDialog(user);

    await user.click(
      within(dialog).getByRole('radio', { name: /Ver y editar/ })
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Subir grupo' })
    ).toBeNull();
    const copyLink = within(dialog).getByRole('button', {
      name: 'Copiar link',
    });
    await waitFor(() => expect(copyLink).toBeEnabled());
    await user.click(copyLink);

    await waitFor(() =>
      expect(copied).toHaveBeenLastCalledWith(
        `${window.location.origin}/g/${links.editCode}`
      )
    );
  });

  it('quien solo mira no elige: copia el resumen con el link para ver', async () => {
    const { user, links } = await sharedSetup('view');
    const copied = spyClipboard();
    await user.click(
      await screen.findByRole('button', { name: 'Copiar resumen' })
    );
    await waitFor(() =>
      expect(copied).toHaveBeenLastCalledWith(
        expect.stringContaining(`/g/${links.viewCode}`)
      )
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
