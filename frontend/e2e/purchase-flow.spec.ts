import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { loginWithCredentials, registerAccountFromWelcome, uniqueEmail } from './helpers/auth';

const SEEDED_USER = {
  email: 'user@shopping-list.local',
  password: 'user123',
};

const PASSWORD_VALUE = 'E2ePassword123!';
const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');

function uniqueName(prefix: string): string {
  return `${prefix} ${randomUUID().slice(0, 8)}`;
}

async function loginSeeded(page: Page, context: BrowserContext): Promise<void> {
  await page.goto('/');
  await loginWithCredentials(page, context, SEEDED_USER.email, SEEDED_USER.password);
}

async function openCatalog(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Productos', exact: true }).click();
  await expect(page).toHaveURL(/\/productos\/catalogo$/);
  await expect(page.getByRole('heading', { name: 'Catálogo base' })).toBeVisible();
}

async function registerAndLogin(
  page: Page,
  context: BrowserContext,
  prefix: string,
): Promise<void> {
  const email = uniqueEmail(prefix);
  await page.goto('/');
  await registerAccountFromWelcome(page, {
    email,
    password: PASSWORD_VALUE,
    firstName: 'Productos',
    lastName: 'E2E',
  });
  await loginWithCredentials(page, context, email, PASSWORD_VALUE);
}

async function openOwnProducts(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Productos', exact: true }).click();
  await expect(page).toHaveURL(/\/productos\/catalogo$/);
  await page.getByRole('link', { name: 'Mis productos', exact: true }).click();
  await expect(page).toHaveURL(/\/productos\/mis-productos$/);
  await expect(page.getByRole('heading', { name: 'Mis productos' })).toBeVisible();
}

async function chooseCategory(page: Page, triggerName: string, optionName: string): Promise<void> {
  await page.getByRole('button', { name: triggerName, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Categoría' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('radio', { name: optionName }).click();
  await expect(dialog).toHaveCount(0);
}

async function auditAccessibility(page: Page): Promise<void> {
  await page.addScriptTag({ path: AXE_PATH });
  const violations = await page.evaluate(async () => {
    const { axe } = window as unknown as {
      axe: {
        run: (context: Document) => Promise<{
          violations: Array<{
            id: string;
            nodes: Array<{ target: unknown; failureSummary?: string }>;
          }>;
        }>;
      };
    };
    const result = await axe.run(document);
    return result.violations.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        failureSummary: node.failureSummary,
      })),
    }));
  });
  expect(violations).toEqual([]);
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

test.describe('Productos propios', () => {
  test('crea un producto propio y lo muestra en Mis productos', async ({ page, context }) => {
    await registerAndLogin(page, context, 'crear-producto');
    await openOwnProducts(page);

    await expect(page.getByText('Todavía no tienes productos propios')).toBeVisible();
    await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos\/nuevo$/);
    await expect(page.getByRole('heading', { name: 'Nuevo producto propio' })).toBeVisible();

    const name = uniqueName('Aceite de ajo');
    await page.getByLabel('Nombre', { exact: true }).fill(name);
    await page.getByLabel('Descripción', { exact: true }).fill('Aceite aromatizado casero');
    await chooseCategory(page, 'Categoría', 'Despensa');
    await page.getByLabel('Unidad por defecto', { exact: true }).selectOption({ label: 'l' });
    await page.getByLabel('Calorías', { exact: true }).fill('120');
    await page.getByLabel('Unidad de las calorías', { exact: true }).selectOption({ label: 'ml' });
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();

    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByRole('heading', { name: 'Mis productos' })).toBeVisible();
    await expect(page.getByText(`Producto propio “${name}” creado.`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver producto', exact: true })).toBeVisible();

    const item = page.getByRole('listitem').filter({ hasText: name });
    await expect(item).toBeVisible();
    await expect(item.getByText('l', { exact: true })).toBeVisible();
  });

  test('crea un producto propio desde un producto base', async ({ page, context }) => {
    await registerAndLogin(page, context, 'crear-desde-base');
    await openCatalog(page);

    await page
      .getByRole('button', { name: 'Crear un producto propio a partir de “Leche entera”' })
      .click();
    await expect(page).toHaveURL(/\/productos\/mis-productos\/nuevo$/);
    await expect(page.getByRole('heading', { name: 'Nuevo producto propio' })).toBeVisible();
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Leche entera');
    await expect(page.getByLabel('Descripción', { exact: true })).toHaveValue(
      'Leche de vaca entera, sin desnatar',
    );
    await expect(
      page.getByRole('button', { name: 'Categoría: Lácteos', exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Unidad por defecto', { exact: true })).toHaveValue('L');
    await expect(page.getByLabel('Unidad de las calorías', { exact: true })).toHaveValue('ML');

    const name = uniqueName('Leche entera E2E');
    await page.getByLabel('Nombre', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();

    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByText(`Producto propio “${name}” creado.`)).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();

    await page.getByRole('link', { name: 'Ver producto', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos\/[^/]+$/);
    await expect(page.getByRole('heading', { name: 'Editar producto propio' })).toBeVisible();
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(name);
    await expect(page.getByLabel('Descripción', { exact: true })).toHaveValue(
      'Leche de vaca entera, sin desnatar',
    );
    await expect(
      page.getByRole('button', { name: 'Categoría: Lácteos', exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Unidad por defecto', { exact: true })).toHaveValue('L');
    await expect(page.getByLabel('Calorías', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Unidad de las calorías', { exact: true })).toHaveValue('ML');
  });

  test('edita un producto propio y vacía descripción, categoría y calorías', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'editar-producto');
    await openOwnProducts(page);
    await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click();

    const name = uniqueName('Producto para editar');
    await page.getByLabel('Nombre', { exact: true }).fill(name);
    await page.getByLabel('Descripción', { exact: true }).fill('Descripción inicial');
    await chooseCategory(page, 'Categoría', 'Lácteos');
    await page.getByLabel('Unidad por defecto', { exact: true }).selectOption({ label: 'kg' });
    await page.getByLabel('Calorías', { exact: true }).fill('120');
    await page.getByLabel('Unidad de las calorías', { exact: true }).selectOption({ label: 'g' });
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();

    await page.getByRole('button', { name: `Editar “${name}”`, exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos\/[^/]+$/);
    await expect(page.getByRole('heading', { name: 'Editar producto propio' })).toBeVisible();
    await expect(page.getByLabel('Descripción', { exact: true })).toHaveValue(
      'Descripción inicial',
    );
    await expect(
      page.getByRole('button', { name: 'Categoría: Lácteos', exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Calorías', { exact: true })).toHaveValue('120');

    const updatedName = uniqueName('Producto editado');
    await page.getByLabel('Nombre', { exact: true }).fill(updatedName);
    await page.getByLabel('Descripción', { exact: true }).fill('');
    await chooseCategory(page, 'Categoría: Lácteos', 'Sin categoría');
    await page.getByLabel('Unidad por defecto', { exact: true }).selectOption({ label: 'unidad' });
    await page.getByLabel('Calorías', { exact: true }).fill('');
    await page.getByLabel('Unidad de las calorías', { exact: true }).selectOption({
      label: 'unidad',
    });
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();

    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    const item = page.getByRole('listitem').filter({ hasText: updatedName });
    await expect(item).toBeVisible();
    await expect(item.getByText('unidad', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: `Editar “${updatedName}”`, exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Editar producto propio' })).toBeVisible();
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(updatedName);
    await expect(page.getByLabel('Descripción', { exact: true })).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Categoría', exact: true })).toBeVisible();
    await expect(page.getByLabel('Unidad por defecto', { exact: true })).toHaveValue('UNIT');
    await expect(page.getByLabel('Calorías', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Unidad de las calorías', { exact: true })).toHaveValue('UNIT');
  });

  test('borra un producto propio y desaparece de Mis productos', async ({ page, context }) => {
    await registerAndLogin(page, context, 'borrar-producto');
    await openOwnProducts(page);
    await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click();

    const name = uniqueName('Producto para borrar');
    await page.getByLabel('Nombre', { exact: true }).fill(name);
    await page.getByLabel('Unidad por defecto', { exact: true }).selectOption({ label: 'g' });
    await page.getByLabel('Unidad de las calorías', { exact: true }).selectOption({ label: 'g' });
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();

    await page.getByRole('button', { name: `Borrar producto “${name}”`, exact: true }).click();
    let dialog = page.getByRole('dialog', { name: `¿Borrar “${name}”?` });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(
        'Este producto se borrará de tus productos propios. Esta acción no se puede deshacer.',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'No borrar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();

    await page.getByRole('button', { name: `Borrar producto “${name}”`, exact: true }).click();
    dialog = page.getByRole('dialog', { name: `¿Borrar “${name}”?` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Borrar producto', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    await expect(page.getByText('Todavía no tienes productos propios')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Todavía no tienes productos propios')).toBeVisible();
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  });

  test('muestra los avisos de obligatorios vacíos con auditoría de accesibilidad', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'validacion-producto');
    await openOwnProducts(page);
    await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Nuevo producto propio' })).toBeVisible();

    await page.getByRole('button', { name: 'Guardar', exact: true }).click();

    await expect(page).toHaveURL(/\/productos\/mis-productos\/nuevo$/);
    await expect(page.getByText('Escribe un nombre.', { exact: true })).toBeVisible();
    await expect(page.getByText('Elige la unidad por defecto.', { exact: true })).toBeVisible();
    await expect(page.getByText('Elige la unidad de las calorías.', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Nuevo producto propio' })).toBeVisible();

    await auditAccessibility(page);

    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByText('Todavía no tienes productos propios')).toBeVisible();
  });
});
