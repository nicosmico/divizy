import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InMemorySharedBackend } from '@/data/shared';
import { makeGroup } from '@/domain/test-utils/fixtures';
import { currentPath, renderWithProviders } from '@/test/render-with-providers';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

const group = makeGroup({
  name: 'Viaje a Pucón',
  members: ['Ana', 'Beto', 'Carla'],
  expenses: [
    {
      id: 'e1',
      description: 'Supermercado',
      amount: 10_000,
      payer: 'Ana',
      among: ['Ana', 'Beto', 'Carla'],
    },
    {
      id: 'e2',
      description: 'Taxi',
      amount: 3_000,
      payer: 'Beto',
      among: ['Ana', 'Beto'],
    },
  ],
  payments: [{ id: 'p1', from: 'Beto', to: 'Ana', amount: 500 }],
});

/** Opens the group with its link para ver, as «me». */
async function viewOnly(viewer: { memberId: string } | { none: true }) {
  const backend = new InMemorySharedBackend();
  const { links } = await backend.phone('ana').create(group);
  return renderWithProviders(undefined, {
    route: `/g/${links.viewCode}`,
    sharedGateway: backend.phone('me'),
    viewers: { 'group:g1': viewer },
  });
}

describe('Hacer una copia editable (link para ver)', () => {
  it('pide confirmación con el texto de la copia aparte y Cancelar no crea nada', async () => {
    const { user, repository } = await viewOnly({ none: true });
    await user.click(
      await screen.findByRole('button', { name: 'Hacer una copia editable' })
    );
    const dialog = await screen.findByRole('dialog', {
      name: '¿Hacer una copia editable?',
    });
    expect(dialog).toHaveTextContent(
      'Es una copia aparte: lo que cambies no le llega al grupo compartido'
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await repository.list()).toEqual([]);
  });

  it('crea un grupo propio, va a sus gastos y avisa', async () => {
    const { user, repository } = await viewOnly({ none: true });
    await user.click(
      await screen.findByRole('button', { name: 'Hacer una copia editable' })
    );
    await user.click(
      await screen.findByRole('button', { name: 'Hacer copia' })
    );

    expect(
      await screen.findByText(
        'Copia creada. Los cambios que hagas aquí son solo tuyos.'
      )
    ).toBeInTheDocument();
    const [copy] = await repository.list();
    expect(copy.name).toBe('Viaje a Pucón (copia)');
    expect(copy.id).not.toBe('g1');
    expect(copy.expenses).toHaveLength(2);
    expect(copy.payments).toHaveLength(1);
    await waitFor(() =>
      expect(currentPath()).toBe(`/groups/${copy.id}/expenses`)
    );
  });

  it('lleva «quién eres» del grupo compartido al miembro de la copia', async () => {
    const { user, repository, viewerRepository } = await viewOnly({
      memberId: 'Beto',
    });
    await user.click(
      await screen.findByRole('button', { name: 'Hacer una copia editable' })
    );
    await user.click(
      await screen.findByRole('button', { name: 'Hacer copia' })
    );
    await screen.findByText(/Copia creada/);
    const [copy] = await repository.list();
    expect(copy.members[1]?.name).toBe('Beto');
    expect(await viewerRepository.get({ kind: 'group', id: copy.id })).toEqual({
      memberId: copy.members[1]?.id,
    });
  });
});
