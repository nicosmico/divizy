import { expect, test } from '@playwright/test';

import { expectNoSeriousViolations } from './axe';
import { makeGroup } from '../src/domain/test-utils/fixtures';
import { openEditGroup } from './payments';
import { reloadAsNewSession } from './install';
import { sampleGroups, seedGroups } from './seed';

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`accesibilidad (axe, sin violaciones serious ni critical), modo ${colorScheme}`, () => {
    // The system theme drives the app: no choice is saved in localStorage.
    test.use({ colorScheme });

    test('Mis grupos vacío y Crear grupo', async ({ page }) => {
      await page.goto('/');
      await expect(
        page.getByRole('heading', { name: 'Divide gastos sin enredos' })
      ).toBeVisible();
      await expectNoSeriousViolations(page);

      await page.getByRole('link', { name: 'Crear mi primer grupo' }).click();
      await expect(
        page.getByRole('heading', { name: 'Crear grupo' })
      ).toBeVisible();
      await expectNoSeriousViolations(page);

      // With errors shown.
      await page.getByRole('button', { name: 'Crear grupo' }).click();
      await expect(page.getByRole('alert').first()).toBeVisible();
      await expectNoSeriousViolations(page);
    });

    test('Mis grupos con grupos', async ({ page }) => {
      await seedGroups(page, sampleGroups());
      await page.goto('/');
      await expect(
        page.getByRole('heading', { name: 'Mis grupos' })
      ).toBeVisible();
      await expectNoSeriousViolations(page);
    });

    test('Mis grupos con la invitación a instalar y su guía', async ({
      page,
    }) => {
      await seedGroups(page, sampleGroups());
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'userAgent', {
          get: () =>
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        });
      });
      await page.goto('/');
      await reloadAsNewSession(page);
      await expect(
        page.getByRole('heading', {
          name: '¿Quieres Divizy como app en tu teléfono?',
        })
      ).toBeVisible();
      await expectNoSeriousViolations(page);

      await page.getByRole('button', { name: 'Ver cómo' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Instala Divizy como app' })
      ).toBeVisible();
      await expectNoSeriousViolations(page);
    });

    test('Preguntas frecuentes, con una pregunta abierta', async ({ page }) => {
      await page.goto('/preguntas');
      await expect(
        page.getByRole('heading', { name: 'Preguntas frecuentes' })
      ).toBeVisible();
      await expectNoSeriousViolations(page);

      await page.goto('/preguntas#pruebas');
      await expect(page.locator('details#pruebas')).toHaveAttribute('open', '');
      await expectNoSeriousViolations(page);
    });

    test('Gastos, formulario de gasto abierto', async ({ page }) => {
      await seedGroups(page, sampleGroups());
      await page.goto('/groups/g1/expenses');
      await expect(page.getByText('Supermercado')).toBeVisible();
      await expectNoSeriousViolations(page);

      await page.getByRole('button', { name: /Agregar gasto/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Nuevo gasto' });
      await expect(dialog).toBeVisible();
      await expectNoSeriousViolations(page);

      // With validation errors.
      await dialog.getByRole('button', { name: 'Guardar' }).click();
      await expect(dialog.getByRole('alert').first()).toBeVisible();
      await expectNoSeriousViolations(page);
    });

    test('Formulario de gasto en modo Montos y Partes', async ({ page }) => {
      await seedGroups(page, sampleGroups());
      await page.goto('/groups/g1/expenses');
      await page.getByRole('button', { name: /Agregar gasto/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Nuevo gasto' });
      await dialog.getByLabel('Monto', { exact: true }).fill('100000');
      await dialog.getByRole('radio', { name: 'Montos' }).click();
      await expect(dialog.getByLabel('Monto de Ana')).toBeVisible();
      await expectNoSeriousViolations(page);

      // With the "faltan" line and the error shown.
      await dialog.getByLabel('Monto de Ana').fill('1');
      await dialog.getByRole('button', { name: 'Guardar' }).click();
      await expect(dialog.getByRole('alert').first()).toBeVisible();
      await expectNoSeriousViolations(page);

      await dialog.getByRole('radio', { name: 'Partes' }).click();
      await expect(dialog.getByLabel('Partes de Ana')).toBeVisible();
      await expectNoSeriousViolations(page);

      await dialog.getByRole('radio', { name: '%' }).click();
      await expect(dialog.getByLabel('Porcentaje de Ana')).toBeVisible();
      await expectNoSeriousViolations(page);
    });
    test('Saldos con el desglose abierto', async ({ page }) => {
      await seedGroups(page, sampleGroups());
      await page.goto('/groups/g1/balances');
      await expect(page.getByText('Para quedar al día')).toBeVisible();
      await expectNoSeriousViolations(page);

      await page
        .getByRole('button', { name: /^Ana\s*(Le deben|Debe|Al día)/ })
        .click();
      await expect(page.getByText('Lo que gastó en el grupo')).toBeVisible();
      await expectNoSeriousViolations(page);

      await page
        .getByRole('button', { name: /^Marcar como pagado/ })
        .first()
        .click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectNoSeriousViolations(page);
    });

    test('Saldos con la tarjeta de Registrar pagos y el interruptor', async ({
      page,
    }) => {
      await seedGroups(page, [
        makeGroup({
          name: 'Asado',
          members: ['Ana', 'Beto', 'Carla'],
          expenses: [
            { amount: 45000, payer: 'Ana', among: ['Ana', 'Beto', 'Carla'] },
          ],
        }),
      ]);
      await page.goto('/groups/g1/balances');
      await expect(
        page.getByRole('region', { name: '¿Van a ir pagando de a poco?' })
      ).toBeVisible();
      await expectNoSeriousViolations(page);

      await openEditGroup(page);
      await expect(
        page.getByRole('switch', { name: 'Registrar pagos' })
      ).toBeVisible();
      await expectNoSeriousViolations(page);
    });

    test('Miembros y diálogo de eliminar miembro', async ({ page }) => {
      await seedGroups(page, sampleGroups());
      await page.goto('/groups/g1/members');
      await expect(page.getByText('3 miembros')).toBeVisible();
      await expectNoSeriousViolations(page);

      await page.getByRole('button', { name: 'Eliminar a Beto' }).click();
      const dialog = page.getByRole('dialog', { name: 'Eliminar a Beto' });
      await expect(dialog).toBeVisible();
      await expectNoSeriousViolations(page);

      await expect(dialog.getByText('Así cambian las cuentas')).toBeVisible();
      await expectNoSeriousViolations(page);
    });
  });
}
