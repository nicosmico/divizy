import { describe, expect, it } from 'vitest';

import {
  routeTemplate,
  sanitizeEvent,
  sanitizeReferrer,
  sanitizeUrl,
  scrubText,
} from './sanitize';

describe('routeTemplate', () => {
  it.each([
    ['/', '/'],
    ['', '/'],
    ['/groups/new', '/groups/new'],
    ['/g/AbCdEfGh_-123456', '/g/[code]'],
    ['/groups/abc', '/groups/[id]'],
    ['/groups/abc_-X/expenses', '/groups/[id]/expenses'],
    ['/groups/abc_-X/balances', '/groups/[id]/balances'],
    ['/groups/abc_-X/members', '/groups/[id]/members'],
    ['/groups/abc_-X/balances/', '/groups/[id]/balances'],
    ['/groups/abc/loquesea', '/groups/[id]/[other]'],
    ['/groups/abc/expenses/extra', '/groups/[id]/[other]'],
    ['/shared', '/shared'],
    ['/shared/expenses', '/shared/expenses'],
    ['/shared/balances', '/shared/balances'],
    ['/shared/Zk3_-9aB', '/shared/[id]'],
    ['/shared/Zk3_-9aB/expenses', '/shared/[id]/expenses'],
    ['/shared/Zk3_-9aB/balances', '/shared/[id]/balances'],
    ['/shared/Zk3_-9aB/otra', '/shared/[id]/[other]'],
    ['/preguntas', '/preguntas'],
    ['/preguntas/', '/preguntas'],
    ['/preguntas/algo', '/[other]'],
    ['/Casa-de-Marcelo', '/[other]'],
    ['/x/y/z', '/[other]'],
  ])('%s -> %s', (path, expected) => {
    expect(routeTemplate(path)).toBe(expected);
  });

  it('es idempotente: un template vuelve a ser el mismo template', () => {
    for (const path of [
      '/',
      '/groups/new',
      '/groups/abc/members',
      '/shared',
      '/shared/abc/balances',
      '/preguntas',
      '/Casa-de-Marcelo',
    ]) {
      const once = routeTemplate(path);
      expect(routeTemplate(once)).toBe(once);
    }
  });
});

describe('sanitizeUrl', () => {
  it('quita el hash y el query, y deja solo el template', () => {
    expect(
      sanitizeUrl(
        'https://divizy.web.app/groups/abc_-X/expenses?f=ana&q=asado#v3.SECRETO'
      )
    ).toBe('https://divizy.web.app/groups/[id]/expenses');
    expect(
      sanitizeUrl('https://divizy.web.app/shared/expenses#v3.SECRETO')
    ).toBe('https://divizy.web.app/shared/expenses');
  });

  it('devuelve undefined si no es una URL', () => {
    expect(sanitizeUrl('no es una url')).toBeUndefined();
  });
});

describe('sanitizeReferrer', () => {
  it('deja solo el origen', () => {
    expect(
      sanitizeReferrer('https://www.google.com/search?q=dividir+gastos#x')
    ).toBe('https://www.google.com');
  });

  it('mantiene $direct y descarta lo que no entiende', () => {
    expect(sanitizeReferrer('$direct')).toBe('$direct');
    expect(sanitizeReferrer('???')).toBeUndefined();
  });
});

describe('scrubText', () => {
  it('convierte las rutas de la app en templates y quita query y hash de otras URLs', () => {
    expect(
      scrubText(
        'Fallo en https://divizy.web.app/shared/expenses#v3.AAAA y en https://api.example.com/x/y?token=1#z'
      )
    ).toBe(
      'Fallo en https://divizy.web.app/shared/expenses y en https://api.example.com/x/y'
    );
    expect(
      scrubText('ruta https://divizy.web.app/groups/abc_-X/balances?f=1')
    ).toBe('ruta https://divizy.web.app/groups/[id]/balances');
  });

  it('oculta un payload de link suelto y deja el resto del mensaje', () => {
    expect(scrubText('No se pudo leer #v3.abc_-DEF123 (formato)')).toBe(
      'No se pudo leer #[hash] (formato)'
    );
    expect(
      scrubText('Missing or insufficient permissions: invites/AbCdEfGh_-123456')
    ).toBe('Missing or insufficient permissions: invites/[code]');
    expect(scrubText('abrió /g/AbCdEfGh_-123456 sin red')).toBe(
      'abrió /g/[code] sin red'
    );
    expect(scrubText('TypeError: x is undefined')).toBe(
      'TypeError: x is undefined'
    );
  });
});

describe('sanitizeEvent', () => {
  const VERSION = '2026.12.01.2';

  it('reescribe las propiedades de dirección que agrega PostHog', () => {
    const result = sanitizeEvent(
      {
        event: '$pageview',
        properties: {
          $current_url:
            'https://divizy.web.app/groups/abc_-X/expenses?q=asado#v3.SECRETO',
          $pathname: '/groups/abc_-X/expenses',
          $host: 'divizy.web.app',
          $referrer: 'https://www.google.com/search?q=gastos',
          $referring_domain: 'www.google.com',
          $session_entry_url: 'https://divizy.web.app/shared#v3.SECRETO',
          $session_entry_pathname: '/shared',
          $session_entry_referrer: 'https://t.co/abc?x=1',
          $initial_current_url: 'https://divizy.web.app/shared/Zk3#v3.S',
          $initial_pathname: '/shared/Zk3',
          title: 'Casa de Marcelo',
          visit_number: '3',
        },
      },
      VERSION
    );
    expect(result?.properties).toEqual({
      $current_url: 'https://divizy.web.app/groups/[id]/expenses',
      $pathname: '/groups/[id]/expenses',
      $host: 'divizy.web.app',
      $referrer: 'https://www.google.com',
      $referring_domain: 'www.google.com',
      $session_entry_url: 'https://divizy.web.app/shared',
      $session_entry_pathname: '/shared',
      $session_entry_referrer: 'https://t.co',
      $initial_current_url: 'https://divizy.web.app/shared/[id]',
      $initial_pathname: '/shared/[id]',
      visit_number: '3',
      app: 'divizy',
      version: VERSION,
    });
  });

  it('ninguna propiedad enviada contiene el hash ni el query', () => {
    const result = sanitizeEvent(
      {
        event: '$pageview',
        properties: {
          $current_url: 'https://x.app/shared/expenses?f=a#v3.SECRETO',
          $referrer: 'https://x.app/shared/expenses?f=a#v3.SECRETO',
        },
      },
      VERSION
    );
    const text = JSON.stringify(result);
    expect(text).not.toContain('SECRETO');
    expect(text).not.toContain('#');
    expect(text).not.toContain('?');
  });

  it('en una excepción conserva mensaje y stack, sin hash ni query', () => {
    const result = sanitizeEvent(
      {
        event: '$exception',
        properties: {
          $current_url: 'https://divizy.web.app/shared/expenses#v3.SECRETO',
          $exception_list: [
            {
              type: 'Error',
              value:
                'fallo en https://divizy.web.app/shared/expenses?f=a#v3.SECRETO',
              stacktrace: {
                frames: [
                  {
                    filename: 'https://divizy.web.app/assets/groups-abc.js',
                    lineno: 10,
                    function: 'save',
                  },
                ],
              },
            },
          ],
        },
      },
      VERSION
    );
    const list = result?.properties?.$exception_list as {
      value: string;
      stacktrace: { frames: { filename: string; function: string }[] };
    }[];
    expect(list[0].value).toBe(
      'fallo en https://divizy.web.app/shared/expenses'
    );
    expect(list[0].stacktrace.frames[0]).toMatchObject({
      filename: 'https://divizy.web.app/assets/groups-abc.js',
      function: 'save',
      lineno: 10,
    });
    expect(JSON.stringify(result)).not.toContain('SECRETO');
  });

  it('también limpia $set y $set_once', () => {
    const result = sanitizeEvent(
      {
        event: '$pageview',
        properties: {},
        $set: { $current_url: 'https://x.app/groups/a?b#c' },
        $set_once: { $initial_referrer: 'https://t.co/a?b' },
      },
      VERSION
    );
    expect(result?.$set).toEqual({ $current_url: 'https://x.app/groups/[id]' });
    expect(result?.$set_once).toEqual({ $initial_referrer: 'https://t.co' });
  });

  it.each([
    '$autocapture',
    '$pageleave',
    '$web_vitals',
    '$identify',
    '$set',
    '$feature_flag_called',
    '$snapshot',
    'install_started',
    'algo_inventado',
    // The capture links are gone (decision 246).
    'share_link_created',
    'shared_link_opened',
  ])('descarta el evento %s, que no es nuestro', (event) => {
    expect(sanitizeEvent({ event, properties: {} }, VERSION)).toBeNull();
  });

  it.each([
    '$pageview',
    '$exception',
    'group_created',
    'expense_added',
    'payment_recorded',
    'payments_enabled',
    'payments_card_dismissed',
    'snapshot_copied',
    'summary_shared',
    'install_card_shown',
    'install_card_dismissed',
    'install_clicked',
    'install_prompt_answered',
    'app_installed',
    'first_opened_as_app',
  ])('deja pasar %s y le pone app y version', (event) => {
    const result = sanitizeEvent({ event, properties: {} }, VERSION);
    expect(result?.properties).toMatchObject({
      app: 'divizy',
      version: VERSION,
    });
  });

  it('app y version no se pueden pisar desde fuera', () => {
    const result = sanitizeEvent(
      { event: 'group_created', properties: { app: 'otra', version: 'x' } },
      VERSION
    );
    expect(result?.properties).toMatchObject({
      app: 'divizy',
      version: VERSION,
    });
  });
});
