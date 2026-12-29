import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { loginWithCredentials, registerAccountFromWelcome, uniqueEmail } from './helpers/auth';

const SEEDED_USER = {
  email: 'user@shopping-list.local',
  password: 'user123',
};

const PASSWORD_VALUE = 'E2ePassword123!';

async function loginSeeded(page: Page, context: BrowserContext): Promise<void> {
  await page.goto('/');
  await loginWithCredentials(page, context, SEEDED_USER.email, SEEDED_USER.password);
}

async function openCatalog(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Productos', exact: true }).click();
  await expect(page).toHaveURL(/\/productos\/catalogo$/);
  await expect(page.getByRole('heading', { name: 'Catálogo base' })).toBeVisible();
}

test.describe('Catálogo base', () => {
  test('abre Productos y muestra el catálogo con las semillas', async ({ page, context }) => {
    await loginSeeded(page, context);

    await openCatalog(page);

    await expect(page.getByText('Leche entera', { exact: true })).toBeVisible();
    await expect(page.getByText('Yogur natural', { exact: true })).toBeVisible();
    await expect(page.getByText('Pan de molde', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cargar más resultados' })).toBeVisible();
  });

  test('carga la segunda página del catálogo y desaparece el botón al terminar', async ({
    page,
    context,
  }) => {
    await loginSeeded(page, context);
    await openCatalog(page);

    await expect(page.getByText('Aceite de oliva', { exact: true })).toBeVisible();
    await expect(page.getByText('Pasta de dientes', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Cargar más resultados' }).click();

    await expect(page.getByText('Pasta de dientes', { exact: true })).toBeVisible();
    await expect(page.getByText('Champú', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cargar más resultados' })).toHaveCount(0);
  });

  test('busca productos reales por nombre', async ({ page, context }) => {
    await loginSeeded(page, context);
    await openCatalog(page);

    await expect(page.getByText('Pan de molde', { exact: true })).toBeVisible();
    await page.getByLabel('Buscar por nombre').fill('Leche');
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();

    await expect(page.getByText('Leche entera', { exact: true })).toBeVisible();
    await expect(page.getByText('Pan de molde', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cargar más resultados' })).toHaveCount(0);
  });

  test('filtra productos reales por categoría', async ({ page, context }) => {
    await loginSeeded(page, context);
    await openCatalog(page);

    await expect(page.getByText('Pan de molde', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Categoría', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Categoría' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('radio', { name: 'Lácteos' }).click();

    await expect(page.getByText('Leche entera', { exact: true })).toBeVisible();
    await expect(page.getByText('Yogur natural', { exact: true })).toBeVisible();
    await expect(page.getByText('Queso curado', { exact: true })).toBeVisible();
    await expect(page.getByText('Mantequilla', { exact: true })).toBeVisible();
    await expect(page.getByText('Pan de molde', { exact: true })).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
  });

  test('muestra el estado vacío cuando la búsqueda no tiene coincidencias', async ({
    page,
    context,
  }) => {
    const email = uniqueEmail('catalogo-vacio');
    await page.goto('/');
    await registerAccountFromWelcome(page, {
      email,
      password: PASSWORD_VALUE,
      firstName: 'Catalogo',
      lastName: 'Vacio',
    });
    await loginWithCredentials(page, context, email, PASSWORD_VALUE);
    await openCatalog(page);

    await page.getByLabel('Buscar por nombre').fill('producto inexistente e2e');
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();

    await expect(page.getByText('No hay resultados')).toBeVisible();
    await expect(page.getByText('Leche entera', { exact: true })).toHaveCount(0);
  });

  test('muestra el catálogo en euskera', async ({ page, context }) => {
    await loginSeeded(page, context);

    await page.getByLabel('Idioma').selectOption('eu');
    await expect(page.getByRole('heading', { name: 'Nire zerrendak' })).toBeVisible();
    await page.getByRole('button', { name: 'Produktuak', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/catalogo$/);
    await expect(page.getByRole('heading', { name: 'Katalogo basea' })).toBeVisible();

    await expect(page.getByText('Esne osoa', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Kategoria', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Kategoria' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('radio', { name: 'Esnekiak' })).toBeVisible();
  });
});
