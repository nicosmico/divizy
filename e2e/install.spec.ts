import { expect, test } from '@playwright/test';

import {
  emitInstallPrompt,
  promptedCount,
  reloadAsNewSession,
} from './install';
import { sampleGroups, seedGroups } from './seed';

const CARD_TITLE = '¿Quieres Divizy como app en tu teléfono?';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

test.describe('Instalar como app (con el prompt del navegador)', () => {
  // Chrome on Android: the captured event makes it installable with one tap.
  test.use({ userAgent: ANDROID_CHROME });

  test('con el evento, el ícono del encabezado llama a prompt() en vez de abrir la guía', async ({
    page,
  }) => {
    await page.goto('/');
    const icon = page.getByRole('button', { name: 'Instalar app' });
    await expect(icon).toBeVisible();

    await emitInstallPrompt(page);
    await icon.click();
    expect(await promptedCount(page)).toBe(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('la tarjeta no sale en la primera sesión y sí en la segunda; "Agregar a inicio" llama a prompt()', async ({
    page,
  }) => {
    await seedGroups(page, sampleGroups());
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Mis grupos' })
    ).toBeVisible();
    await emitInstallPrompt(page);
    await expect(
      page.getByRole('button', { name: 'Instalar app' })
    ).toBeVisible();
    await expect(page.getByText(CARD_TITLE)).toHaveCount(0);

    // Reloading in the same session does not count as a new visit.
    await page.reload();
    await emitInstallPrompt(page);
    await expect(
      page.getByRole('button', { name: 'Instalar app' })
    ).toBeVisible();
    await expect(page.getByText(CARD_TITLE)).toHaveCount(0);

    await reloadAsNewSession(page);
    await emitInstallPrompt(page);
    await expect(page.getByRole('heading', { name: CARD_TITLE })).toBeVisible();
    await page.getByRole('button', { name: 'Agregar a inicio' }).click();
    expect(await promptedCount(page)).toBe(1);
  });

  test('"Ahora no" la oculta para siempre, pero el ícono sigue', async ({
    page,
  }) => {
    await seedGroups(page, sampleGroups());
    await page.goto('/');
    await reloadAsNewSession(page);
    await emitInstallPrompt(page);
    await page.getByRole('button', { name: 'Ahora no' }).click();
    await expect(page.getByText(CARD_TITLE)).toHaveCount(0);

    await reloadAsNewSession(page);
    await emitInstallPrompt(page);
    await expect(
      page.getByRole('heading', { name: 'Mis grupos' })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Instalar app' })
    ).toBeVisible();
    await expect(page.getByText(CARD_TITLE)).toHaveCount(0);
  });

  test('sin gastos en ningún grupo no hay tarjeta', async ({ page }) => {
    await seedGroups(page, [sampleGroups()[1]]);
    await page.goto('/');
    await reloadAsNewSession(page);
    await emitInstallPrompt(page);
    await expect(
      page.getByRole('heading', { name: 'Mis grupos' })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Instalar app' })
    ).toBeVisible();
    await expect(page.getByText(CARD_TITLE)).toHaveCount(0);
  });

  test('/preguntas#instalar abre la pregunta y su botón llama a prompt()', async ({
    page,
  }) => {
    await page.goto('/preguntas#instalar');
    const item = page.locator('details#instalar');
    await expect(item).toHaveAttribute('open', '');
    await expect(
      item.getByRole('button', { name: 'Agregar a inicio' })
    ).toHaveCount(0);
    await emitInstallPrompt(page);
    await item.getByRole('button', { name: 'Agregar a inicio' }).click();
    expect(await promptedCount(page)).toBe(1);
  });
});

test.describe('Instalar como app (iPhone Safari: pasos a mano)', () => {
  test.use({ userAgent: IPHONE_SAFARI, viewport: { width: 320, height: 640 } });

  test('el ícono abre la guía; en 320 px el encabezado no desborda', async ({
    page,
  }) => {
    await page.goto('/');
    const icon = page.getByRole('button', { name: 'Instalar app' });
    await expect(icon).toBeVisible();
    const noOverflow = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth
      );
    expect(await noOverflow()).toBe(true);
    const logo = await page.getByRole('link', { name: 'Divizy' }).boundingBox();
    const faq = await page
      .getByRole('link', { name: 'Preguntas frecuentes' })
      .boundingBox();
    const box = await icon.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(logo!.x + logo!.width);
    expect(box!.x + box!.width).toBeLessThanOrEqual(faq!.x + 1);

    await icon.click();
    const dialog = page.getByRole('dialog', {
      name: 'Instala Divizy como app',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('listitem')).toHaveCount(3);
    await expect(
      dialog.getByText('Desliza hacia abajo y toca «Agregar a inicio».')
    ).toBeVisible();
    expect(await noOverflow()).toBe(true);
  });

  test('la tarjeta dice "Ver cómo" y abre la guía', async ({ page }) => {
    await seedGroups(page, sampleGroups());
    await page.goto('/');
    await reloadAsNewSession(page);
    await expect(page.getByRole('heading', { name: CARD_TITLE })).toBeVisible();
    await page.getByRole('button', { name: 'Ver cómo' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Instala Divizy como app' })
    ).toBeVisible();
  });
});
