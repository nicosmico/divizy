import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeGroup } from '@/domain/test-utils/fixtures';
import { renderWithProviders } from '@/test/render-with-providers';
import { captureInstallPrompt } from './install-store';
import { DISMISSED_KEY, VISITS_KEY } from './invite-storage';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1';
const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.20.113';
const ANDROID_FIREFOX =
  'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0';

const CARD_TITLE = '¿Quieres Divizy como app en tu teléfono?';

const withExpenses = () =>
  makeGroup({
    name: 'Viaje',
    members: ['Ana', 'Beto'],
    expenses: [{ amount: 1000, payer: 'Ana', among: ['Ana', 'Beto'] }],
  });
const withoutExpenses = () => makeGroup({ name: 'Casa', members: ['Ana'] });

function setUserAgent(userAgent: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

function setStandalone(value: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: value && query.includes('standalone'),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
}

function fakePromptEvent() {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  const prompt = vi.fn().mockResolvedValue(undefined);
  Object.assign(event, {
    prompt,
    userChoice: Promise.resolve({ outcome: 'accepted' }),
  });
  return { event, prompt };
}

let stopCapture: (() => void) | undefined;

beforeEach(() => {
  window.localStorage.clear();
  stopCapture = captureInstallPrompt();
});

afterEach(() => {
  stopCapture?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function secondSession() {
  window.localStorage.setItem(VISITS_KEY, '2');
}

describe('captura de beforeinstallprompt', () => {
  it('hace preventDefault, y prompt() se usa una sola vez', async () => {
    const { event, prompt } = fakePromptEvent();
    setUserAgent(
      'Mozilla/5.0 (Linux; Android 14) Chrome/126 Mobile Safari/537.36'
    );
    secondSession();
    const { user } = renderWithProviders(undefined, {
      groups: [withExpenses()],
    });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);

    await user.click(
      await screen.findByRole('button', { name: 'Agregar a inicio' })
    );
    expect(prompt).toHaveBeenCalledTimes(1);
    // Used: the prompt button is gone (manual steps take over).
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Agregar a inicio' })
      ).not.toBeInTheDocument()
    );
    expect(
      screen.getByRole('button', { name: 'Ver cómo' })
    ).toBeInTheDocument();
  });

  it('appinstalled lo deja como instalada', async () => {
    setUserAgent(IPHONE_SAFARI);
    renderWithProviders();
    expect(
      await screen.findByRole('button', { name: 'Instalar app' })
    ).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Instalar app' })
      ).not.toBeInTheDocument()
    );
  });
});

describe('ícono del encabezado', () => {
  it('aparece antes de Preguntas frecuentes en iPhone', async () => {
    setUserAgent(IPHONE_SAFARI);
    renderWithProviders();
    const install = await screen.findByRole('button', { name: 'Instalar app' });
    const faq = screen.getByRole('link', { name: 'Preguntas frecuentes' });
    expect(
      install.compareDocumentPosition(faq) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('no aparece en escritorio', async () => {
    renderWithProviders();
    await screen.findByRole('link', { name: 'Preguntas frecuentes' });
    expect(
      screen.queryByRole('button', { name: 'Instalar app' })
    ).not.toBeInTheDocument();
  });

  it('no aparece si la app ya está instalada', async () => {
    setUserAgent(IPHONE_SAFARI);
    setStandalone(true);
    renderWithProviders();
    await screen.findByRole('link', { name: 'Preguntas frecuentes' });
    expect(
      screen.queryByRole('button', { name: 'Instalar app' })
    ).not.toBeInTheDocument();
  });

  it('con el prompt capturado lo muestra directo, sin guía', async () => {
    setUserAgent(
      'Mozilla/5.0 (Linux; Android 14) Chrome/126 Mobile Safari/537.36'
    );
    const { user } = renderWithProviders();
    const { event, prompt } = fakePromptEvent();
    act(() => {
      window.dispatchEvent(event);
    });
    await user.click(
      await screen.findByRole('button', { name: 'Instalar app' })
    );
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('en iPhone Safari abre la guía con los tres pasos', async () => {
    setUserAgent(IPHONE_SAFARI);
    const { user } = renderWithProviders();
    await user.click(
      await screen.findByRole('button', { name: 'Instalar app' })
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Instala Divizy como app',
    });
    expect(dialog).toHaveAccessibleDescription(
      'Estás en Safari: son 3 pasos, sin tienda de apps.'
    );
    const steps = within(dialog).getAllByRole('listitem');
    expect(steps).toHaveLength(3);
    expect(steps[1]).toHaveTextContent(
      'Desliza hacia abajo y toca «Agregar a inicio».'
    );
    expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('guía por plataforma', () => {
  it.each([
    [
      IPHONE_CHROME,
      'Toca el botón Compartir, en la barra de la dirección.',
      3,
      'Chrome',
    ],
    [ANDROID_FIREFOX, 'Abre el menú del navegador.', 2, 'tu navegador'],
  ])('%#: pasos propios', async (userAgent, firstStep, count, browser) => {
    setUserAgent(userAgent);
    const { user } = renderWithProviders();
    await user.click(
      await screen.findByRole('button', { name: 'Instalar app' })
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleDescription(
      `Estás en ${browser}: son ${count} pasos, sin tienda de apps.`
    );
    const steps = within(dialog).getAllByRole('listitem');
    expect(steps).toHaveLength(count);
    expect(steps[0]).toHaveTextContent(firstStep);
  });

  it('en una app como Instagram explica que hay que abrirlo en el navegador y copia el link', async () => {
    setUserAgent(IPHONE_INSTAGRAM);
    const { user } = renderWithProviders();
    await user.click(
      await screen.findByRole('button', { name: 'Instalar app' })
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Abre el link en Safari o en Chrome');
    await user.click(
      within(dialog).getByRole('button', { name: 'Copiar link' })
    );
    expect(await navigator.clipboard.readText()).toBe(window.location.href);
    expect(await screen.findByText('Link copiado')).toBeInTheDocument();
  });
});

describe('tarjeta en Mis grupos', () => {
  beforeEach(() => setUserAgent(IPHONE_SAFARI));

  it('aparece con todas las condiciones y "Ver cómo" abre la guía', async () => {
    secondSession();
    const { user } = renderWithProviders(undefined, {
      groups: [withExpenses()],
    });
    expect(
      await screen.findByRole('heading', { name: CARD_TITLE })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no tienes que descargar nada de una tienda/)
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver cómo' }));
    expect(
      await screen.findByRole('dialog', { name: 'Instala Divizy como app' })
    ).toBeInTheDocument();
  });

  it('no aparece en la primera sesión', async () => {
    window.localStorage.setItem(VISITS_KEY, '1');
    renderWithProviders(undefined, { groups: [withExpenses()] });
    await screen.findByRole('heading', { name: 'Mis grupos' });
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
  });

  it('no aparece si ningún grupo tiene gastos', async () => {
    secondSession();
    renderWithProviders(undefined, { groups: [withoutExpenses()] });
    await screen.findByRole('heading', { name: 'Mis grupos' });
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
  });

  it('no aparece sin grupos (bienvenida)', async () => {
    secondSession();
    renderWithProviders();
    await screen.findByRole('heading', { name: 'Divide gastos sin enredos' });
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
  });

  it('no aparece en escritorio ni si ya está instalada', async () => {
    secondSession();
    vi.restoreAllMocks();
    const desktop = renderWithProviders(undefined, {
      groups: [withExpenses()],
    });
    await screen.findByRole('heading', { name: 'Mis grupos' });
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
    desktop.unmount();

    setUserAgent(IPHONE_SAFARI);
    setStandalone(true);
    renderWithProviders(undefined, { groups: [withExpenses()] });
    await screen.findByRole('heading', { name: 'Mis grupos' });
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
  });

  it('no aparece si ya se descartó', async () => {
    secondSession();
    window.localStorage.setItem(DISMISSED_KEY, '1');
    renderWithProviders(undefined, { groups: [withExpenses()] });
    await screen.findByRole('heading', { name: 'Mis grupos' });
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
  });

  it('"Ahora no" la oculta y no vuelve; el ícono sigue', async () => {
    secondSession();
    const { user, unmount } = renderWithProviders(undefined, {
      groups: [withExpenses()],
    });
    await user.click(await screen.findByRole('button', { name: 'Ahora no' }));
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
    expect(window.localStorage.getItem(DISMISSED_KEY)).toBe('1');
    expect(
      screen.getByRole('button', { name: 'Instalar app' })
    ).toBeInTheDocument();
    unmount();

    renderWithProviders(undefined, { groups: [withExpenses()] });
    await screen.findByRole('heading', { name: 'Mis grupos' });
    expect(screen.queryByText(CARD_TITLE)).not.toBeInTheDocument();
  });

  it('con el prompt capturado el botón es "Agregar a inicio" y lo llama directo', async () => {
    // Android without the event yet: manual steps until the browser offers it.
    setUserAgent(ANDROID_FIREFOX);
    secondSession();
    const { user } = renderWithProviders(undefined, {
      groups: [withExpenses()],
    });
    await screen.findByRole('heading', { name: CARD_TITLE });
    expect(
      screen.getByRole('button', { name: 'Ver cómo' })
    ).toBeInTheDocument();
    const { event, prompt } = fakePromptEvent();
    act(() => {
      window.dispatchEvent(event);
    });
    await user.click(
      await screen.findByRole('button', { name: 'Agregar a inicio' })
    );
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});

describe('Preguntas frecuentes', () => {
  it('"instalar" tiene el botón que abre la guía', async () => {
    setUserAgent(IPHONE_SAFARI);
    const { user } = renderWithProviders(undefined, {
      route: '/preguntas#instalar',
    });
    const item = await screen.findByText('¿Se puede instalar como app?');
    await waitFor(() =>
      expect(document.getElementById('instalar')).toHaveAttribute('open')
    );
    expect(item).toBeInTheDocument();
    await user.click(
      within(document.getElementById('instalar')!).getByRole('button', {
        name: 'Ver cómo',
      })
    );
    expect(
      await screen.findByRole('dialog', { name: 'Instala Divizy como app' })
    ).toBeInTheDocument();
  });

  it('en escritorio no hay botón, solo texto general', async () => {
    renderWithProviders(undefined, { route: '/preguntas#instalar' });
    await screen.findByText('¿Se puede instalar como app?');
    const answer = document.getElementById('instalar')!;
    expect(within(answer).queryByRole('button')).not.toBeInTheDocument();
    expect(answer).toHaveTextContent('En iPhone, toca Compartir');
  });
});
