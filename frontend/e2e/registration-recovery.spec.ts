import { test, expect } from '@playwright/test';
import {
  loginFromWelcome,
  loginWithCredentials,
  registerAccountFromWelcome,
  requestPasswordRecovery,
  setNewPasswordFromRecoveryLink,
  uniqueEmail,
} from './helpers/auth';
import { clearMailpit, waitForRecoveryLink } from './helpers/mailpit';

const PASSWORD_VALUE = 'E2ePassword123!';

const NEW_PASSWORD_VALUE = 'E2eNewPassword456!';

test.describe('Registro y recuperación de contraseña', () => {
  test('registra una cuenta nueva e inicia sesión', async ({ page, context }) => {
    const email = uniqueEmail('registro');

    await page.goto('/');
    await registerAccountFromWelcome(page, {
      email,
      password: PASSWORD_VALUE,
      firstName: 'Registro',
      lastName: 'E2E',
    });
    await loginWithCredentials(page, context, email, PASSWORD_VALUE);

    await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();
    await expect(page.getByText('Todavía no tienes listas')).toBeVisible();
  });

  test('solicita recuperación, lee el enlace en Mailpit, fija contraseña nueva e inicia sesión', async ({
    page,
    context,
  }) => {
    const email = uniqueEmail('recuperacion');

    await clearMailpit();
    await page.goto('/');
    await registerAccountFromWelcome(page, {
      email,
      password: PASSWORD_VALUE,
      firstName: 'Recuperacion',
      lastName: 'E2E',
    });

    await context.clearCookies();
    await page.goto('/');
    await requestPasswordRecovery(page, email);

    const recoveryLink = await waitForRecoveryLink(email);
    await setNewPasswordFromRecoveryLink(page, recoveryLink, NEW_PASSWORD_VALUE);

    await context.clearCookies();
    await page.goto('/');
    await loginFromWelcome(page, email, NEW_PASSWORD_VALUE);

    await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();
    await expect(page.getByText('Todavía no tienes listas')).toBeVisible();
  });
});
