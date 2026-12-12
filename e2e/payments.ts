import { expect, type Page } from '@playwright/test';

/** Opens "Editar grupo" from any screen of a group you can edit. */
export async function openEditGroup(page: Page) {
  await page.getByRole('button', { name: 'Opciones del grupo' }).click();
  await page.getByRole('menuitem', { name: /Editar grupo/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar grupo' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Turns on "Registrar pagos" (ADR 0014) from "Editar grupo". Payments are off
 * by default, so every flow that uses "Marcar como pagado" starts with this.
 */
export async function enablePayments(page: Page) {
  const dialog = await openEditGroup(page);
  await dialog.getByRole('switch', { name: 'Registrar pagos' }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
}
