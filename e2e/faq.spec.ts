import { expect, test } from '@playwright/test';

import { sampleGroups, seedGroups } from './seed';

test.describe('Preguntas frecuentes', () => {
  test('desde la bienvenida se llega a todas las preguntas', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Ver todas las preguntas' }).click();
    await expect(page).toHaveURL(/\/preguntas$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Preguntas frecuentes' })
    ).toBeVisible();
    await expect(page.locator('main details')).toHaveCount(8);
  });

  test('«¿Divizy mide algo?» explica la medición anónima', async ({ page }) => {
    await page.goto('/preguntas#medicion');
    const item = page.locator('details#medicion');
    await expect(item).toHaveAttribute('open', '');
    await expect(
      item.getByText('Nunca enviamos nombres, montos')
    ).toBeVisible();
    await expect(item.getByText('No usamos cookies')).toBeVisible();
  });

  test('el ícono del encabezado abre las preguntas', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Preguntas frecuentes' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Preguntas frecuentes' })
    ).toBeVisible();
  });

  test('desde Saldos, las preguntas y "Volver" regresan a Saldos', async ({
    page,
  }) => {
    await seedGroups(page, sampleGroups());
    await page.goto('/groups/g1/balances');
    // The help links left Saldos (decision 242): the answers live in the FAQ.
    await expect(
      page.getByRole('link', { name: '¿Por qué estas transferencias?' })
    ).toHaveCount(0);
    await page.getByRole('link', { name: 'Preguntas frecuentes' }).click();
    const item = page.locator('details#transferencias');
    await item.locator('summary').click();
    await expect(
      item.getByText('Busca la menor cantidad posible de transferencias')
    ).toBeVisible();

    // "Volver" goes back to Saldos, not to the start.
    await page.getByRole('link', { name: 'Volver' }).click();
    await expect(page).toHaveURL(/\/groups\/g1\/balances$/);
    await expect(
      page.getByRole('heading', { name: 'Para quedar al día' })
    ).toBeVisible();
  });

  test('un link con # abre su pregunta al cargar', async ({ page }) => {
    await page.goto('/preguntas#datos');
    await expect(page.locator('details#datos')).toHaveAttribute('open', '');
    await expect(page.locator('main details[open]')).toHaveCount(1);
  });

  test('abierta directamente, "Volver" lleva al inicio', async ({ page }) => {
    await page.goto('/preguntas');
    await page.getByRole('link', { name: 'Volver' }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
