import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { currentPath, renderWithProviders } from '@/test/render-with-providers';
import { QUESTIONS } from './questions';

vi.mock('@/lib/app-version', () => ({ APP_VERSION: '2026.12.01.2' }));

describe('Preguntas frecuentes', () => {
  it('muestra el título y las 8 preguntas como ítems expandibles', async () => {
    renderWithProviders(undefined, { route: '/preguntas' });
    expect(
      await screen.findByRole('heading', { name: 'Preguntas frecuentes' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('Lo que más nos preguntan sobre Divizy.')
    ).toBeInTheDocument();
    const items = document.querySelectorAll('main details');
    expect(items).toHaveLength(8);
    expect([...items].map((item) => item.id)).toEqual([
      'datos',
      'medicion',
      'costo',
      'otro-telefono',
      'instalar',
      'cuentas',
      'transferencias',
      'pruebas',
    ]);
    for (const item of items) expect(item).not.toHaveAttribute('open');
    expect(QUESTIONS.map((q) => q.question)).toEqual(
      [...items].map((item) => item.querySelector('summary')?.textContent)
    );
  });

  it('con grupos compartidos explica cuándo se borra uno', async () => {
    vi.stubEnv('VITE_SHARED_GROUPS', 'true');
    try {
      renderWithProviders(undefined, {
        route: '/preguntas#compartido-borrado',
      });
      await waitFor(() =>
        expect(document.getElementById('compartido-borrado')).toHaveAttribute(
          'open'
        )
      );
      expect(screen.getByText(/si nadie lo abre en 12 meses/)).toBeVisible();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('con grupos compartidos, compartir habla de los links del grupo y no de capturas', async () => {
    vi.stubEnv('VITE_SHARED_GROUPS', 'true');
    try {
      renderWithProviders(undefined, { route: '/preguntas#compartir' });
      await waitFor(() =>
        expect(document.getElementById('compartir')).toHaveAttribute('open')
      );
      const main = screen.getByRole('main');
      expect(
        within(document.getElementById('compartir')!).getByText(/link para ver/)
      ).toBeVisible();
      expect(document.getElementById('editar-compartido')).not.toBeNull();
      expect(main).not.toHaveTextContent(/captura|una foto del grupo/i);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('al final dice la versión de la app', async () => {
    renderWithProviders(undefined, { route: '/preguntas' });
    expect(await screen.findByText('Versión 2026.12.01.2')).toBeInTheDocument();
  });

  it('abre y cierra una pregunta al tocarla', async () => {
    const { user } = renderWithProviders(undefined, { route: '/preguntas' });
    await user.click(
      await screen.findByText('¿Necesito cuenta? ¿Cuesta algo?')
    );
    expect(document.getElementById('costo')).toHaveAttribute('open');
    await user.click(screen.getByText('¿Necesito cuenta? ¿Cuesta algo?'));
    expect(document.getElementById('costo')).not.toHaveAttribute('open');
  });

  it('/preguntas#transferencias abre esa pregunta y deja las demás cerradas', async () => {
    renderWithProviders(undefined, { route: '/preguntas#transferencias' });
    await screen.findByRole('heading', { name: 'Preguntas frecuentes' });
    await waitFor(() =>
      expect(document.getElementById('transferencias')).toHaveAttribute('open')
    );
    expect(document.querySelectorAll('main details[open]')).toHaveLength(1);
  });

  it('un hash desconocido no abre nada', async () => {
    renderWithProviders(undefined, { route: '/preguntas#nada' });
    await screen.findByRole('heading', { name: 'Preguntas frecuentes' });
    expect(document.querySelectorAll('main details[open]')).toHaveLength(0);
  });

  it('el link a GitHub abre en otra pestaña, de forma segura y avisándolo', async () => {
    renderWithProviders(undefined, { route: '/preguntas' });
    const link = await screen.findByRole('link', {
      name: /revisarlo en GitHub/,
    });
    expect(link).toHaveAttribute('href', 'https://github.com/nicosmico/divizy');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAccessibleName(
      /^revisarlo en GitHub\s?\(se abre en otra pestaña\)$/
    );
  });

  it('"Volver" vuelve a la pantalla desde donde se abrió', async () => {
    const { user } = renderWithProviders(undefined, { route: '/groups/new' });
    await user.click(
      await screen.findByRole('link', { name: 'Preguntas frecuentes' })
    );
    await waitFor(() => expect(currentPath()).toBe('/preguntas'));
    await user.click(await screen.findByRole('link', { name: 'Volver' }));
    await waitFor(() => expect(currentPath()).toBe('/groups/new'));
  });

  it('abierta directamente (sin pantalla anterior), "Volver" lleva al inicio', async () => {
    const { user } = renderWithProviders(undefined, { route: '/preguntas' });
    await user.click(await screen.findByRole('link', { name: 'Volver' }));
    await waitFor(() => expect(currentPath()).toBe('/'));
    expect(
      await screen.findByRole('heading', { name: 'Divide gastos sin enredos' })
    ).toBeInTheDocument();
  });

  it('pone el título del documento mientras está abierta', async () => {
    const { user } = renderWithProviders(undefined, { route: '/preguntas' });
    await screen.findByRole('heading', { name: 'Preguntas frecuentes' });
    expect(document.title).toBe('Preguntas frecuentes · Divizy');
    await user.click(screen.getByRole('link', { name: 'Volver' }));
    await waitFor(() =>
      expect(document.title).toBe(
        'Divizy: divide gastos en grupo, gratis y sin registro'
      )
    );
  });
});

describe('Preguntas frecuentes en la bienvenida', () => {
  it('muestra solo las 3 primeras y el link a todas', async () => {
    const { user } = renderWithProviders();
    const heading = await screen.findByRole('heading', {
      name: 'Preguntas frecuentes',
    });
    expect(heading.tagName).toBe('H2');
    const items = document.querySelectorAll('main details');
    expect([...items].map((item) => item.id)).toEqual([
      'datos',
      'costo',
      'otro-telefono',
    ]);
    await user.click(
      within(document.querySelector('main')!).getByRole('link', {
        name: 'Ver todas las preguntas',
      })
    );
    await waitFor(() => expect(currentPath()).toBe('/preguntas'));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Preguntas frecuentes',
      })
    ).toBeInTheDocument();
  });
});

describe('Encabezado', () => {
  it('tiene el ícono de ayuda hacia las preguntas, en todas las pantallas', async () => {
    const { user } = renderWithProviders(undefined, { route: '/groups/new' });
    const link = await screen.findByRole('link', {
      name: 'Preguntas frecuentes',
    });
    expect(link).toHaveAttribute('href', '/preguntas');
    await user.click(link);
    await waitFor(() => expect(currentPath()).toBe('/preguntas'));
  });
});
