import { randomUUID } from 'node:crypto';
import { expect, type BrowserContext, type Page } from '@playwright/test';

export const APP_ORIGIN = 'http://localhost:5173';

export interface AccountCredentials {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
}

export async function registerAccountFromWelcome(
  page: Page,
  account: AccountCredentials,
): Promise<void> {
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  await page.getByRole('link', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/realms\/shopping-list\/protocol\/openid-connect\/registrations/);
  await page.locator('#username').fill(account.email);
  await page.locator('#email').fill(account.email);
  await page.locator('#firstName').fill(account.firstName ?? 'E2E');
  await page.locator('#lastName').fill(account.lastName ?? 'Usuario');
  await page.locator('#password').fill(account.password);
  await page.locator('#password-confirm').fill(account.password);
  await page.locator('input[type=submit]').click();
  await expect(page).toHaveURL((url) => url.origin === APP_ORIGIN, { timeout: 15_000 });
}

export async function loginWithCredentials(
  page: Page,
  context: BrowserContext,
  email: string,
  password: string,
): Promise<void> {
  await context.clearCookies();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  await loginFromWelcome(page, email, password);
  await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();
}

export async function submitLoginForm(page: Page, email: string, password: string): Promise<void> {
  await expect(page.locator('#username')).toBeVisible();
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await expect(page).toHaveURL(/\/listas$/, { timeout: 15_000 });
}

export async function loginFromWelcome(page: Page, email: string, password: string): Promise<void> {
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/realms\/shopping-list\/protocol\/openid-connect\/auth/);
  await submitLoginForm(page, email, password);
}

export async function logoutFromApp(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.waitForURL(
    (url) => url.pathname === '/realms/shopping-list/protocol/openid-connect/logout',
    { timeout: 15_000 },
  );
  const confirmation = page
    .locator('form button[type="submit"], form input[type="submit"]')
    .first();
  await expect(confirmation).toBeVisible({ timeout: 10_000 });
  await confirmation.click();
  await expect(page).toHaveURL((url) => url.origin === APP_ORIGIN && url.pathname === '/', {
    timeout: 15_000,
  });
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
}

export async function requestPasswordRecovery(page: Page, email: string): Promise<void> {
  await expect(page.getByRole('link', { name: '¿Has olvidado tu contraseña?' })).toBeVisible();
  await page.getByRole('link', { name: '¿Has olvidado tu contraseña?' }).click();
  await expect(page).toHaveURL(
    /\/realms\/shopping-list\/protocol\/openid-connect\/forgot-credentials/,
  );
  await page.locator('#username').fill(email);
  await page.locator('form button[type="submit"]').click();
  await expect(
    page.getByText('You should receive an email shortly with further instructions.'),
  ).toBeVisible();
}

export async function setNewPasswordFromRecoveryLink(
  page: Page,
  link: string,
  newPassword: string,
): Promise<void> {
  await page.goto(link);
  await expect(page.locator('#password-new')).toBeVisible();
  await page.locator('#password-new').fill(newPassword);
  await page.locator('#password-confirm').fill(newPassword);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('#password-new')).not.toBeVisible({ timeout: 15_000 });
}
