import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemorySharedBackend } from '@/data/shared';
import type { Group } from '@/domain';
import { makeGroup } from '@/domain/test-utils/fixtures';
import { track } from '@/lib/analytics';
import { renderWithProviders } from '@/test/render-with-providers';
import { paymentsCardKey } from '../payments-card-storage';

vi.mock('@/lib/analytics', () => ({ track: vi.fn(), captureError: vi.fn() }));

const ROUTE = '/groups/g1/balances';
const CARD_TITLE = '¿Van a ir pagando de a poco?';

/** Ana +5.166, Beto −1.833, Carla −3.333: two suggested transfers. */
function debts(over: { recordPayments?: boolean; payments?: boolean } = {}) {
  return makeGroup({
    members: ['Ana', 'Beto', 'Carla'],
    recordPayments: over.recordPayments ?? false,
    expenses: [
      {
        id: 'e1',
        description: 'Supermercado',
        amount: 10000,
        payer: 'Ana',
        among: ['Ana', 'Beto', 'Carla'],
      },
      {
        id: 'e2',
        description: 'Taxi',
        amount: 3000,
        payer: 'Beto',
        among: ['Ana', 'Beto'],
      },
    ],
    payments: over.payments ? [{ from: 'Carla', to: 'Ana', amount: 1000 }] : [],
  });
}

const card = () => screen.queryByRole('region', { name: CARD_TITLE });

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(track).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Saldos con "Registrar pagos" apagado', () => {
  it('muestra las transferencias sugeridas sin "Marcar como pagado" ni pagos registrados', async () => {
    renderWithProviders(undefined, { route: ROUTE, groups: [debts()] });
    const section = (
      await screen.findByRole('heading', { name: 'Para quedar al día' })
    ).closest('section')!;
    expect(within(section).getAllByRole('listitem')).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: /^Marcar como pagado/ })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Pagos registrados' })
    ).not.toBeInTheDocument();
    // The math does not change.
    expect(document.getElementById('status-heading')).toHaveTextContent(
      'Pendiente: $5.166 por saldar'
    );
  });

  it('ofrece la tarjeta, con su texto', async () => {
    renderWithProviders(undefined, { route: ROUTE, groups: [debts()] });
    const region = await screen.findByRole('region', { name: CARD_TITLE });
    expect(
      within(region).getByText(
        'Activa «Registrar pagos» para anotar las transferencias que ya se hicieron y que los saldos queden al día. Es útil en viajes largos o para los gastos de la casa.'
      )
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('button', { name: 'Activar' })
    ).toBeVisible();
    expect(
      within(region).getByRole('button', { name: 'Ahora no' })
    ).toBeVisible();
  });

  it('"Activar" enciende los pagos, mide el origen y la tarjeta desaparece', async () => {
    const { user, repository } = renderWithProviders(undefined, {
      route: ROUTE,
      groups: [debts()],
    });
    const region = await screen.findByRole('region', { name: CARD_TITLE });
    await user.click(within(region).getByRole('button', { name: 'Activar' }));
    expect(
      await screen.findByText('Registrar pagos activado')
    ).toBeInTheDocument();
    expect((await repository.get('g1'))?.recordPayments).toBe(true);
    expect(track).toHaveBeenCalledWith('payments_enabled', {
      source: 'balances_card',
    });
    expect(card()).not.toBeInTheDocument();
    expect(
      await screen.findAllByRole('button', { name: /^Marcar como pagado/ })
    ).toHaveLength(2);
  });

  it('"Ahora no" la oculta para siempre en ese grupo, en este dispositivo', async () => {
    const { user, unmount } = renderWithProviders(undefined, {
      route: ROUTE,
      groups: [debts()],
    });
    const region = await screen.findByRole('region', { name: CARD_TITLE });
    await user.click(within(region).getByRole('button', { name: 'Ahora no' }));
    expect(card()).not.toBeInTheDocument();
    expect(window.localStorage.getItem(paymentsCardKey('g1'))).toBe('1');
    expect(track).toHaveBeenCalledWith('payments_card_dismissed');
    expect(track).not.toHaveBeenCalledWith(
      'payments_enabled',
      expect.anything()
    );
    unmount();

    renderWithProviders(undefined, { route: ROUTE, groups: [debts()] });
    await screen.findByRole('heading', { name: 'Para quedar al día' });
    expect(card()).not.toBeInTheDocument();
  });

  it('descartarla en otro grupo no la oculta aquí', async () => {
    window.localStorage.setItem(paymentsCardKey('otro'), '1');
    renderWithProviders(undefined, { route: ROUTE, groups: [debts()] });
    expect(
      await screen.findByRole('region', { name: CARD_TITLE })
    ).toBeVisible();
  });

  it('si el almacenamiento falla, la tarjeta igual se muestra y se puede cerrar', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { user } = renderWithProviders(undefined, {
      route: ROUTE,
      groups: [debts()],
    });
    const region = await screen.findByRole('region', { name: CARD_TITLE });
    await user.click(within(region).getByRole('button', { name: 'Ahora no' }));
    await waitFor(() => expect(card()).not.toBeInTheDocument());
  });

  it('sin transferencias sugeridas no hay tarjeta', async () => {
    const settled = makeGroup({
      members: ['Ana', 'Beto'],
      expenses: [{ id: 'e1', amount: 1000, payer: 'Ana', among: ['Ana'] }],
    });
    renderWithProviders(undefined, { route: ROUTE, groups: [settled] });
    await screen.findByText('¡Están al día! 🎉');
    expect(card()).not.toBeInTheDocument();
  });
});

describe('Saldos con "Registrar pagos" encendido', () => {
  it('queda como siempre y no ofrece la tarjeta', async () => {
    renderWithProviders(undefined, {
      route: ROUTE,
      groups: [debts({ recordPayments: true })],
    });
    expect(
      await screen.findAllByRole('button', { name: /^Marcar como pagado/ })
    ).toHaveLength(2);
    expect(card()).not.toBeInTheDocument();
  });

  it('un grupo con pagos se comporta como encendido aunque lo guardado diga que no', async () => {
    renderWithProviders(undefined, {
      route: ROUTE,
      groups: [debts({ payments: true })],
    });
    expect(
      await screen.findByRole('heading', { name: 'Pagos registrados' })
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /^Marcar como pagado/ }).length
    ).toBeGreaterThan(0);
    expect(card()).not.toBeInTheDocument();
  });
});

describe('Solo lectura (link para ver) y "Registrar pagos"', () => {
  async function viewOnly(group: Group) {
    const backend = new InMemorySharedBackend();
    const { links } = await backend.phone('ana').create(group);
    const { user } = renderWithProviders(undefined, {
      route: `/g/${links.viewCode}`,
      sharedGateway: backend.phone('me'),
      viewers: { 'group:g1': { none: true } },
    });
    await user.click(await screen.findByRole('link', { name: 'Saldos' }));
  }

  it('sin pagos no muestra la tarjeta ni "Marcar como pagado"', async () => {
    await viewOnly(debts());
    await screen.findByRole('heading', { name: 'Para quedar al día' });
    expect(card()).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Marcar como pagado/ })
    ).not.toBeInTheDocument();
  });

  it('con pagos los muestra, solo de lectura', async () => {
    await viewOnly(debts({ payments: true }));
    expect(
      await screen.findByRole('heading', { name: 'Pagos registrados' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Marcar como pagado/ })
    ).not.toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
  });
});
