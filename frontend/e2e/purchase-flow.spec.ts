import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import {
  loginFromWelcome,
  loginWithCredentials,
  registerAccountFromWelcome,
  uniqueEmail,
} from './helpers/auth';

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
  const listsHeading = page.getByRole('heading', { name: 'Mis listas' });
  const loginButton = page.getByRole('button', { name: 'Iniciar sesión' });
  await expect(listsHeading.or(loginButton)).toBeVisible();
  if (await loginButton.isVisible()) {
    await context.clearCookies();
    await loginFromWelcome(page, email, PASSWORD_VALUE);
  }
  await expect(listsHeading).toBeVisible();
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

async function createOwnProduct(page: Page, name: string, category: string): Promise<void> {
  await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click();
  await expect(page).toHaveURL(/\/productos\/mis-productos\/nuevo$/);
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await chooseCategory(page, 'Categoría', category);
  await page.getByLabel('Unidad por defecto', { exact: true }).selectOption({ label: 'unidad' });
  await page
    .getByLabel('Unidad de las calorías', { exact: true })
    .selectOption({ label: 'unidad' });
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page).toHaveURL(/\/productos\/mis-productos$/);
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

async function createList(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Nueva lista', exact: true }).click();
  await page.getByLabel('Nombre de la lista').fill(name);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('link', { name: `Abrir lista “${name}”` })).toBeVisible();
}

async function openList(page: Page, name: string): Promise<void> {
  await page.getByRole('link', { name: `Abrir lista “${name}”` }).click();
  await expect(page).toHaveURL(/\/listas\/[^/]+$/);
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

async function openAddPanel(page: Page) {
  await page.getByRole('button', { name: 'Añadir productos', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Añadir productos' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function addBaseProductFromPanel(page: Page, productName: string) {
  const dialog = page.getByRole('dialog', { name: 'Añadir productos' });
  await dialog
    .getByRole('button', { name: `Añadir “${productName}” a la lista`, exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: `Quitar “${productName}” de la lista` }),
  ).toBeAttached();
}

async function filterPanelByCategory(
  page: Page,
  currentTrigger: string,
  category: string,
): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Añadir productos' });
  await dialog.getByRole('button', { name: currentTrigger, exact: true }).click();
  const categoryDialog = page.getByRole('dialog', { name: 'Categoría' });
  await expect(categoryDialog).toBeVisible();
  await categoryDialog.getByRole('radio', { name: category }).click();
  await expect(categoryDialog).toHaveCount(0);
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

  test('crea un producto propio desde un producto base vaciando descripción, categoría y calorías', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'crear-desde-base-vaciado');
    await openCatalog(page);

    await page
      .getByRole('button', { name: 'Crear un producto propio a partir de “Queso curado”' })
      .click();
    await expect(page).toHaveURL(/\/productos\/mis-productos\/nuevo$/);
    await expect(page.getByRole('heading', { name: 'Nuevo producto propio' })).toBeVisible();
    await expect(page.getByLabel('Descripción', { exact: true })).toHaveValue(
      'Queso de leche de oveja con maduración prolongada',
    );
    await expect(
      page.getByRole('button', { name: 'Categoría: Lácteos', exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Calorías', { exact: true })).toHaveValue('350');

    const name = uniqueName('Queso curado E2E');
    await page.getByLabel('Nombre', { exact: true }).fill(name);
    await page.getByLabel('Descripción', { exact: true }).fill('');
    await chooseCategory(page, 'Categoría: Lácteos', 'Sin categoría');
    await page.getByLabel('Calorías', { exact: true }).fill('');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();

    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByText(`Producto propio “${name}” creado.`)).toBeVisible();
    await page.getByRole('link', { name: 'Ver producto', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos\/[^/]+$/);
    await expect(page.getByRole('heading', { name: 'Editar producto propio' })).toBeVisible();
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(name);
    await expect(page.getByLabel('Descripción', { exact: true })).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Categoría', exact: true })).toBeVisible();
    await expect(page.getByLabel('Calorías', { exact: true })).toHaveValue('');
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

  test('filtra Mis productos por categoría y quita el filtro', async ({ page, context }) => {
    await registerAndLogin(page, context, 'filtro-propios');
    await openOwnProducts(page);
    const dairyName = uniqueName('Producto lácteo');
    const bakeryName = uniqueName('Producto panadería');
    await createOwnProduct(page, dairyName, 'Lácteos');
    await createOwnProduct(page, bakeryName, 'Panadería');

    await page.getByRole('button', { name: 'Categoría', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Categoría' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('radio', { name: 'Lácteos' }).click();

    await expect(page.getByRole('listitem').filter({ hasText: dairyName })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: bakeryName })).toHaveCount(0);

    await page.getByRole('button', { name: 'Categoría: Lácteos', exact: true }).click();
    const reopened = page.getByRole('dialog', { name: 'Categoría' });
    await reopened.getByRole('radio', { name: 'Todas las categorías' }).click();

    await expect(page.getByRole('listitem').filter({ hasText: dairyName })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: bakeryName })).toBeVisible();
  });
});

test.describe('Listas e ítems', () => {
  test('crea una lista vacía y añade productos base y propios desde el panel con búsqueda y filtro', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'lista-items');
    const ownName = uniqueName('Yogur casero');
    await openOwnProducts(page);
    await createOwnProduct(page, ownName, 'Lácteos');
    await page.getByRole('button', { name: 'Listas', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();

    const listName = uniqueName('Compra completa');
    await createList(page, listName);
    await openList(page, listName);
    await expect(page.getByText('Esta lista está vacía')).toBeVisible();
    await expect(
      page.getByText('Añade productos del catálogo base o de tus productos.'),
    ).toBeVisible();

    const dialog = await openAddPanel(page);
    await expect(dialog.getByText('Leche entera', { exact: true })).toBeVisible();
    await dialog.getByLabel('Buscar por nombre').fill('Leche');
    await dialog.getByRole('button', { name: 'Buscar', exact: true }).click();
    await expect(dialog.getByText('Leche entera', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Pan de molde', { exact: true })).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Limpiar búsqueda', exact: true }).click();
    await expect(dialog.getByText('Pan de molde', { exact: true })).toBeVisible();
    await filterPanelByCategory(page, 'Categoría', 'Lácteos');
    await expect(dialog.getByText('Leche entera', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Pan de molde', { exact: true })).toHaveCount(0);
    await addBaseProductFromPanel(page, 'Leche entera');
    await expect(dialog).toBeVisible();

    await dialog.getByRole('tab', { name: 'Mis productos', exact: true }).click();
    await expect(dialog.getByText(ownName, { exact: true })).toBeVisible();
    await filterPanelByCategory(page, 'Categoría', 'Lácteos');
    await expect(dialog.getByText(ownName, { exact: true })).toBeVisible();
    await dialog
      .getByRole('button', { name: `Añadir “${ownName}” a la lista`, exact: true })
      .click();
    await expect(dialog).toBeVisible();
    await expect(
      page.getByRole('button', { name: `Quitar “${ownName}” de la lista` }),
    ).toBeAttached();

    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Añadir productos' })).toHaveCount(0);
    const rows = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: /^Quitar / }) });
    await expect(rows).toHaveCount(2);
    await expect(page.getByText('Pendiente', { exact: true })).toHaveCount(2);
    await auditAccessibility(page);
  });

  test('añade dos veces el mismo producto, marca como comprado, pliega los comprados y quita un ítem', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'marcar-quitar');
    const listName = uniqueName('Compra marcada');
    await createList(page, listName);
    await openList(page, listName);

    const dialog = await openAddPanel(page);
    await dialog.getByText('Leche entera', { exact: true }).waitFor();
    await addBaseProductFromPanel(page, 'Leche entera');
    const addButton = dialog.getByRole('button', {
      name: 'Añadir “Leche entera” a la lista',
      exact: true,
    });
    await expect(addButton).not.toHaveAttribute('aria-disabled', 'true');
    await addButton.click();
    await expect(
      dialog.getByText('Este producto ya está en la lista.', { exact: true }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Quitar “Leche entera” de la lista' }),
    ).toHaveCount(1);

    const item = page.getByRole('listitem').filter({ hasText: 'Leche entera' });
    await expect(item.getByText('Pendiente', { exact: true })).toBeVisible();
    const toggle = item.getByRole('button', {
      name: 'Comprado: “Leche entera”',
      exact: true,
    });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(item.getByText('Comprado', { exact: true })).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const divider = page.getByRole('button', { name: 'Ocultar elementos marcados', exact: true });
    await expect(divider).toHaveAttribute('aria-expanded', 'true');

    await divider.click();
    await expect(
      page.getByRole('button', { name: 'Mostrar elementos marcados', exact: true }),
    ).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Leche entera', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Mostrar elementos marcados', exact: true }).click();
    await expect(page.getByText('Leche entera', { exact: true })).toBeVisible();
    await auditAccessibility(page);

    await page
      .getByRole('button', { name: 'Quitar “Leche entera” de la lista', exact: true })
      .click();
    await expect(page.getByText('Esta lista está vacía')).toBeVisible();
  });

  test('desmarca un ítem y vuelve a pendientes en la posición que le corresponde por fecha de alta', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'desmarcar');
    const listName = uniqueName('Compra desmarcada');
    await createList(page, listName);
    await openList(page, listName);
    const dialog = await openAddPanel(page);
    await dialog.getByText('Leche entera', { exact: true }).waitFor();
    await addBaseProductFromPanel(page, 'Leche entera');
    await dialog
      .getByRole('button', { name: 'Añadir “Pan de molde” a la lista', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Quitar “Pan de molde” de la lista', exact: true }),
    ).toBeAttached();
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

    const rows = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: /^Quitar / }) });
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Leche entera');
    await expect(rows.nth(1)).toContainText('Pan de molde');

    const milkToggle = page.getByRole('button', {
      name: 'Comprado: “Leche entera”',
      exact: true,
    });
    await expect(milkToggle).toHaveAttribute('aria-pressed', 'false');
    await milkToggle.click();
    await expect(milkToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(rows.nth(0)).toContainText('Pan de molde');
    await expect(rows.nth(1)).toContainText('Leche entera');

    await milkToggle.click();
    await expect(milkToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(rows.nth(0)).toContainText('Leche entera');
    await expect(rows.nth(1)).toContainText('Pan de molde');
    await expect(
      page.getByRole('button', { name: 'Ocultar elementos marcados', exact: true }),
    ).toHaveCount(0);
  });

  test('edita un producto propio después de añadirlo y el ítem conserva su nombre', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'nombre-snapshot');
    const ownName = uniqueName('Leche de casa');
    const renamed = uniqueName('Leche renombrada');
    await openOwnProducts(page);
    await createOwnProduct(page, ownName, 'Lácteos');
    await page.getByRole('button', { name: 'Listas', exact: true }).click();

    const listName = uniqueName('Compra snapshot');
    await createList(page, listName);
    await openList(page, listName);
    const dialog = await openAddPanel(page);
    await dialog.getByRole('tab', { name: 'Mis productos', exact: true }).click();
    await expect(dialog.getByText(ownName, { exact: true })).toBeVisible();
    await dialog
      .getByRole('button', { name: `Añadir “${ownName}” a la lista`, exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: `Quitar “${ownName}” de la lista` }),
    ).toBeAttached();
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(page.getByText(ownName, { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Volver a mis listas' }).click();
    await page.getByRole('button', { name: 'Productos', exact: true }).click();
    await page.getByRole('link', { name: 'Mis productos', exact: true }).click();
    await page.getByRole('button', { name: `Editar “${ownName}”`, exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Editar producto propio' })).toBeVisible();
    await page.getByLabel('Nombre', { exact: true }).fill(renamed);
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page).toHaveURL(/\/productos\/mis-productos$/);
    await expect(page.getByRole('listitem').filter({ hasText: renamed })).toBeVisible();

    await page.getByRole('button', { name: 'Listas', exact: true }).click();
    await openList(page, listName);
    await expect(page.getByText(ownName, { exact: true })).toBeVisible();
    await expect(page.getByText(renamed, { exact: true })).toHaveCount(0);
  });

  test('borra una lista con ítems y su dirección deja de existir', async ({ page, context }) => {
    await registerAndLogin(page, context, 'borrar-lista');
    const listName = uniqueName('Lista para borrar');
    await createList(page, listName);
    await openList(page, listName);
    const listUrl = page.url();
    const dialog = await openAddPanel(page);
    await dialog.getByText('Leche entera', { exact: true }).waitFor();
    await addBaseProductFromPanel(page, 'Leche entera');
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(page.getByText('Leche entera', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Volver a mis listas' }).click();
    await expect(page.getByRole('heading', { name: 'Mis listas' })).toBeVisible();
    await page.getByRole('button', { name: `Borrar lista “${listName}”`, exact: true }).click();
    const confirm = page.getByRole('dialog', { name: `¿Borrar “${listName}”?` });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Borrar lista', exact: true }).click();
    await expect(page.getByText(listName, { exact: true })).toHaveCount(0);

    await page.goto(listUrl);
    await expect(page).toHaveURL(/\/listas$/);
    await expect(
      page.getByText('No se ha encontrado la lista. Puede que se haya borrado.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: listName })).toHaveCount(0);
  });
});
