import { describe, expect, it } from 'vitest';
import { shouldUseAppCheck } from './app-check';

describe('shouldUseAppCheck', () => {
  it.each([
    ['clave y producción', 'key', 'divizy.web.app', true],
    ['clave y dominio de Firebase', 'key', 'divizy.firebaseapp.com', true],
    ['sin clave', undefined, 'divizy.web.app', false],
    ['clave vacía', '', 'divizy.web.app', false],
    ['preview de un PR', 'key', 'divizy--pr64-claude-abc.web.app', false],
    ['localhost', 'key', 'localhost', false],
    ['otro sitio que termina igual', 'key', 'evil-divizy.web.app', false],
  ])('%s → %s', (_, siteKey, hostname, expected) => {
    expect(shouldUseAppCheck(siteKey, hostname)).toBe(expected);
  });
});
