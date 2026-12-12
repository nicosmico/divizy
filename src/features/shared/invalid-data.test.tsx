import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
} from '@/data/shared';
import { makeExpense, makeGroup } from '@/domain/test-utils/fixtures';
import { renderWithProviders } from '@/test/render-with-providers';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

const group = makeGroup({
  members: ['Ana', 'Beto'],
  expenses: [
    { amount: 3000, payer: 'Ana', among: ['Ana', 'Beto'], description: 'Pan' },
  ],
  name: 'Viaje al sur',
});

async function setup(role: 'edit' | 'view' = 'edit') {
  const backend = new InMemorySharedBackend();
  const { links } = await backend.phone('ana').create(group);
  // Someone with the edit link wrote what the rules accept but the domain
  // does not: a payer who is not in the group.
  backend.groups.get('g1')!.doc.expenses.malo = makeExpense({
    id: 'malo',
    description: 'Asado',
    amount: 50000,
    payer: 'Zoe',
    among: ['Ana', 'Beto'],
  });
  const phone = backend.phone('me');
  const ref = await phone.join(
    role === 'edit' ? links.editCode : links.viewCode
  );
  const result = renderWithProviders(undefined, {
    route: '/groups/g1/expenses',
    sharedGateway: phone,
    sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
    viewers: { 'group:g1': { none: true } },
  });
  await screen.findByRole('heading', { name: 'Viaje al sur' });
  return { backend, ...result };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Datos inválidos en un grupo compartido', () => {
  it('no se cuentan, se avisan y se pueden ver', async () => {
    const { user } = await setup();
    const notice = await screen.findByRole('alert', {
      name: 'Datos inválidos',
    });
    expect(
      within(notice).getByText(
        '1 gasto tiene datos inválidos y no se está contando'
      )
    ).toBeVisible();

    // The total and the list only count «Pan».
    expect(await screen.findByText('$3.000', { selector: 'p' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Asado/ })).toBeNull();

    await user.click(within(notice).getByRole('button', { name: 'Ver' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Gasto no contado',
    });
    expect(within(dialog).getByText('Asado')).toBeVisible();
    expect(within(dialog).getByText('$50.000')).toBeVisible();
    expect(within(dialog).getByText('alguien que ya no está')).toBeVisible();
  });

  it('los saldos tampoco lo cuentan', async () => {
    const { user } = await setup();
    await user.click(await screen.findByRole('link', { name: 'Saldos' }));
    // Only «Pan»: Beto owes Ana half of $3.000 (with «Asado» it would be more).
    expect((await screen.findAllByText(/\$1\.500/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\$25\.000|\$26\.500/)).toBeNull();
  });

  it('Eliminar lo quita para todos', async () => {
    const { backend, user } = await setup();
    const notice = await screen.findByRole('alert', {
      name: 'Datos inválidos',
    });
    await user.click(within(notice).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() =>
      expect(backend.groups.get('g1')!.doc.expenses.malo).toBeUndefined()
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('alert', { name: 'Datos inválidos' })
      ).not.toBeInTheDocument()
    );
  });

  it('con el link para ver solo se puede ver', async () => {
    await setup('view');
    const notice = await screen.findByRole('alert', {
      name: 'Datos inválidos',
    });
    expect(within(notice).getByRole('button', { name: 'Ver' })).toBeVisible();
    expect(
      within(notice).queryByRole('button', { name: 'Eliminar' })
    ).toBeNull();
  });

  it('un grupo con datos dañados se muestra en solo lectura con una copia editable', async () => {
    const backend = new InMemorySharedBackend();
    const { links } = await backend.phone('ana').create(group);
    backend.groups.get('g1')!.doc.name = '';
    const phone = backend.phone('me');
    const ref = await phone.join(links.editCode);
    const { user } = renderWithProviders(undefined, {
      route: '/groups/g1/expenses',
      sharedGateway: phone,
      sharedRefRepository: new InMemorySharedGroupRefRepository([ref]),
      viewers: { 'group:g1': { none: true } },
    });

    expect(
      await screen.findByRole('heading', { name: 'Grupo recuperado' })
    ).toBeVisible();
    expect(screen.getByText(/Este grupo tiene datos dañados/)).toBeVisible();
    expect(
      screen.getByRole('button', { name: /Hacer una copia editable/ })
    ).toBeVisible();
    // The menu only offers what does not edit.
    await user.click(
      screen.getByRole('button', { name: 'Opciones del grupo' })
    );
    expect(
      await screen.findByRole('menuitem', { name: /Salir del grupo/ })
    ).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: /Editar grupo/ })).toBeNull();
  });
});
