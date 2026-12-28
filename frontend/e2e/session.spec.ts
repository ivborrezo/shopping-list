import { test, expect } from '@playwright/test';
import {
  APP_ORIGIN,
  loginFromWelcome,
  loginWithCredentials,
  logoutFromApp,
  registerAccountFromWelcome,
  submitLoginForm,
  uniqueEmail,
} from './helpers/auth';

const SEEDED_USER = {
  email: 'user@shopping-list.local',
  password: 'user123',
};

const PASSWORD_VALUE = 'E2ePassword123!';

test.describe('Sesión', () => {
  test('arranque sin sesión muestra la Bienvenida y redirige al proveedor de identidad', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(page.getByText('Inicia sesión para ver tus listas y tus productos')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mis listas' })).not.toBeVisible();

    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    await expect(page).toHaveURL(/\/realms\/shopping-list\/protocol\/openid-connect\/auth/);
    await expect(page.locator('#username')).toBeVisible();
  });

  test('volver a la aplicación sin completar el inicio muestra la invitación', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/realms\/shopping-list\/protocol\/openid-connect\/auth/);

    await page.goto('/');

    await expect(page.getByText('Inicia sesión para ver tus listas y tus productos')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  });

  test('registro nuevo sin pantalla pedida vuelve a Listas vacías con el nombre visible', async ({
    page,
    context,
  }) => {
    const email = uniqueEmail('sesion');

    await page.goto('/');
    await registerAccountFromWelcome(page, {
      email,
      password: PASSWORD_VALUE,
      firstName: 'Sesion',
      lastName: 'E2E',
    });
    await loginWithCredentials(page, context, email, PASSWORD_VALUE);

    await expect(page).toHaveURL(/\/listas$/);
    await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();
    await expect(page.getByText('Todavía no tienes listas')).toBeVisible();
    await expect(page.getByText('Crea una para empezar a preparar tu compra.')).toBeVisible();
    await expect(page.getByText('Sesion E2E')).toBeVisible();
  });

  test('vuelve a la pantalla pedida antes de iniciar sesión', async ({ page }) => {
    await page.goto('/listas');

    await expect(page).toHaveURL((url) => url.origin === APP_ORIGIN && url.pathname === '/');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/realms\/shopping-list\/protocol\/openid-connect\/auth/);
    await submitLoginForm(page, SEEDED_USER.email, SEEDED_USER.password);

    await expect(page).toHaveURL(/\/listas$/);
    await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();
  });

  test('crea, renombra y borra una lista con sesión válida antes de cerrar sesión', async ({
    page,
    context,
  }) => {
    const email = uniqueEmail('escritura');
    await page.goto('/');
    await registerAccountFromWelcome(page, {
      email,
      password: PASSWORD_VALUE,
      firstName: 'Escritura',
      lastName: 'E2E',
    });
    await loginWithCredentials(page, context, email, PASSWORD_VALUE);
    await expect(page.getByText('Todavía no tienes listas')).toBeVisible();

    await page.getByRole('button', { name: 'Nueva lista' }).click();
    await page.getByLabel('Nombre de la lista').fill('Compra E2E');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Compra E2E', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Renombrar' }).click();
    await page.getByLabel('Nombre de la lista').fill('Compra E2E renombrada');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Compra E2E renombrada', { exact: true })).toBeVisible();
    await expect(page.getByText('Compra E2E', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Borrar lista “Compra E2E renombrada”' }).click();
    const dialog = page.getByRole('dialog', { name: '¿Borrar “Compra E2E renombrada”?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Borrar lista' }).click();
    await expect(page.getByText('Todavía no tienes listas')).toBeVisible();
    await expect(page.getByText('Compra E2E renombrada', { exact: true })).toHaveCount(0);

    await logoutFromApp(page);
  });

  test('cierre en dos pasos, siguiente inicio pide credenciales y reabrir mantiene la invitación', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await loginFromWelcome(page, SEEDED_USER.email, SEEDED_USER.password);

    await logoutFromApp(page);

    const cookies = await context.cookies();
    expect(cookies.find((cookie) => cookie.name === 'SESSION')).toBeUndefined();

    const reopened = await context.newPage();
    await reopened.goto('/');
    await expect(reopened.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
    await reopened.close();

    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/realms\/shopping-list\/protocol\/openid-connect\/auth/);
    await expect(page.locator('#username')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
  });

  test('escritura con la cookie de sesión retirada muestra sesión caducada y no se aplica', async ({
    page,
    context,
  }) => {
    const email = uniqueEmail('caducada');
    await page.goto('/');
    await registerAccountFromWelcome(page, {
      email,
      password: PASSWORD_VALUE,
      firstName: 'Caducada',
      lastName: 'E2E',
    });
    await loginWithCredentials(page, context, email, PASSWORD_VALUE);
    await expect(page.getByText('Todavía no tienes listas')).toBeVisible();

    await page.getByRole('button', { name: 'Nueva lista' }).click();
    await page.getByLabel('Nombre de la lista').fill('No debe guardarse');
    await context.clearCookies({ name: 'SESSION' });

    const writeRequests: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/lists')) {
        writeRequests.push(request.url());
      }
    });
    const responsePromise = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/lists'),
    );

    await page.getByRole('button', { name: 'Guardar' }).click();
    const response = await responsePromise;
    const body = (await response.json()) as { code?: string };
    test.info().annotations.push({
      type: 'sesion-caducada',
      description: `Respuesta real: ${response.status()} ${body.code ?? 'sin código'}`,
    });

    expect(response.status()).toBe(401);
    expect(body.code).toBe('UNAUTHENTICATED');
    expect(writeRequests).toHaveLength(1);
    await expect(page.getByRole('heading', { name: 'Tu sesión ha caducado' })).toBeVisible();
    await expect(
      page.getByText(
        'Por seguridad, tienes que volver a iniciar sesión. Lo que intentabas guardar no se ha guardado.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Volver a iniciar sesión' })).toBeVisible();

    await page.getByRole('button', { name: 'Volver a iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/listas$/, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();
    await expect(page.getByText('Todavía no tienes listas')).toBeVisible();
    await expect(page.getByText('No debe guardarse')).not.toBeVisible();
  });
});
