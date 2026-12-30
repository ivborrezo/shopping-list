import { randomUUID } from 'node:crypto';
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import {
  APP_ORIGIN,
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

const LANGUAGE_LABEL = {
  es: 'Idioma',
  en: 'Language',
  eu: 'Hizkuntza',
} as const;

type Language = keyof typeof LANGUAGE_LABEL;

const DETAIL_TEXTS: Record<
  Language,
  {
    back: string;
    add: string;
    empty: string;
    close: string;
    catalogTab: string;
    ownTab: string;
    searchLabel: string;
    category: string;
    noResults: string;
    productName: string;
    listsButton: string;
    productsButton: string;
    listsHeading: string;
    catalogHeading: string;
  }
> = {
  es: {
    back: 'Volver a mis listas',
    add: 'Añadir productos',
    empty: 'Esta lista está vacía',
    close: 'Cerrar',
    catalogTab: 'Catálogo base',
    ownTab: 'Mis productos',
    searchLabel: 'Buscar por nombre',
    category: 'Categoría',
    noResults: 'No hay resultados',
    productName: 'Leche entera',
    listsButton: 'Listas',
    productsButton: 'Productos',
    listsHeading: 'Mis listas',
    catalogHeading: 'Catálogo base',
  },
  en: {
    back: 'Back to my lists',
    add: 'Add products',
    empty: 'This list is empty',
    close: 'Close',
    catalogTab: 'Base catalog',
    ownTab: 'My products',
    searchLabel: 'Search by name',
    category: 'Category',
    noResults: 'No results',
    productName: 'Whole milk',
    listsButton: 'Lists',
    productsButton: 'Products',
    listsHeading: 'My lists',
    catalogHeading: 'Base catalog',
  },
  eu: {
    back: 'Itzuli nire zerrendetara',
    add: 'Gehitu produktuak',
    empty: 'Zerrenda hau hutsik dago',
    close: 'Itxi',
    catalogTab: 'Katalogo basea',
    ownTab: 'Nire produktuak',
    searchLabel: 'Bilatu izenaren arabera',
    category: 'Kategoria',
    noResults: 'Ez dago emaitzarik',
    productName: 'Esne osoa',
    listsButton: 'Zerrendak',
    productsButton: 'Produktuak',
    listsHeading: 'Nire zerrendak',
    catalogHeading: 'Katalogo basea',
  },
};

const LIST_NOT_FOUND_TEXT: Record<Language, string> = {
  es: 'No se ha encontrado la lista. Puede que se haya borrado.',
  en: 'The list was not found. It may have been deleted.',
  eu: 'Ez da zerrenda aurkitu. Baliteke ezabatuta egotea.',
};

const RAW_KEY_PATTERN =
  /\b(listDetail|filter|lists|shell|catalog|error|common|productForm|ownProducts)\.[a-zA-Z]/;

async function loginSeeded(page: Page, context: BrowserContext): Promise<void> {
  await loginWithCredentials(page, context, SEEDED_USER.email, SEEDED_USER.password);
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
    firstName: 'Idiomas',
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

test.describe('Idiomas', () => {
  test('usa el idioma del navegador y cae en inglés si no está soportado', async ({ browser }) => {
    const cases: Array<{ locale: string; login: string; invitation: string }> = [
      {
        locale: 'es-ES',
        login: 'Iniciar sesión',
        invitation: 'Inicia sesión para ver tus listas y tus productos',
      },
      {
        locale: 'eu-ES',
        login: 'Hasi saioa',
        invitation: 'Hasi saioa zure zerrendak eta produktuak ikusteko',
      },
      {
        locale: 'fr-FR',
        login: 'Log in',
        invitation: 'Log in to see your lists and your products',
      },
    ];

    for (const scenario of cases) {
      const context = await browser.newContext({ locale: scenario.locale });
      const page = await context.newPage();
      await page.goto(`${APP_ORIGIN}/`);
      await expect(page.getByRole('button', { name: scenario.login, exact: true })).toBeVisible();
      await expect(page.getByText(scenario.invitation)).toBeVisible();
      await context.close();
    }
  });

  test('cambia el idioma con el catálogo visible y lo mantiene al recargar', async ({
    page,
    context,
  }) => {
    await loginSeeded(page, context);
    await page.getByRole('button', { name: 'Productos', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Catálogo base' })).toBeVisible();
    await expect(page.getByText('Leche entera', { exact: true })).toBeVisible();

    await page.getByLabel('Idioma').selectOption('eu');

    await expect(page.getByRole('heading', { name: 'Katalogo basea' })).toBeVisible();
    await expect(page.getByText('Esne osoa', { exact: true })).toBeVisible();
    await expect(page.getByText('Leche entera', { exact: true })).toHaveCount(0);

    await page.reload();

    await expect(page.getByRole('heading', { name: 'Katalogo basea' })).toBeVisible();
    await expect(page.getByText('Esne osoa', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Hizkuntza')).toHaveValue('eu');
  });

  test('recorre las pantallas en los tres idiomas sin claves literales', async ({
    page,
    context,
  }) => {
    await registerAndLogin(page, context, 'idiomas-recorrido');
    const listName = `Compra ${randomUUID().slice(0, 8)}`;
    await page.getByRole('button', { name: 'Nueva lista' }).click();
    await page.getByLabel('Nombre de la lista').fill(listName);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.getByRole('link', { name: `Abrir lista “${listName}”` }).click();
    await expect(page).toHaveURL(/\/listas\/[^/]+$/);

    let current: Language = 'es';
    for (const language of ['es', 'en', 'eu'] as const) {
      if (language !== current) {
        await page.getByLabel(LANGUAGE_LABEL[current]).selectOption(language);
        current = language;
      }
      const texts = DETAIL_TEXTS[language];

      await expect(page.getByRole('link', { name: texts.back })).toBeVisible();
      await expect(page.getByText(texts.empty)).toBeVisible();
      const bodyText = await page.locator('body').innerText();
      expect(bodyText).not.toMatch(RAW_KEY_PATTERN);

      await page.getByRole('button', { name: texts.add, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: texts.add });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('tab', { name: texts.catalogTab })).toBeVisible();
      await expect(dialog.getByLabel(texts.searchLabel)).toBeVisible();
      await expect(dialog.getByRole('button', { name: texts.category, exact: true })).toBeVisible();
      await expect(dialog.getByText(texts.productName, { exact: true })).toBeVisible();

      await dialog.getByRole('tab', { name: texts.ownTab }).click();
      await expect(dialog.getByText(texts.noResults)).toBeVisible();
      await expect(dialog.getByRole('button', { name: texts.close, exact: true })).toBeVisible();
      const dialogText = await dialog.innerText();
      expect(dialogText).not.toMatch(RAW_KEY_PATTERN);

      await dialog.getByRole('button', { name: texts.close, exact: true }).click();
      await expect(dialog).toHaveCount(0);

      await page.getByRole('link', { name: texts.back }).click();
      await expect(page.getByRole('heading', { name: texts.listsHeading })).toBeVisible();
      expect(await page.locator('body').innerText()).not.toMatch(RAW_KEY_PATTERN);

      await page.getByRole('button', { name: texts.productsButton, exact: true }).click();
      await expect(page).toHaveURL(/\/productos\/catalogo$/);
      await expect(page.getByRole('heading', { name: texts.catalogHeading })).toBeVisible();
      await expect(page.getByText(texts.productName, { exact: true })).toBeVisible();
      expect(await page.locator('body').innerText()).not.toMatch(RAW_KEY_PATTERN);

      await page.getByRole('button', { name: texts.listsButton, exact: true }).click();
      await expect(page.getByRole('heading', { name: texts.listsHeading })).toBeVisible();
      const openListLabel =
        language === 'es'
          ? `Abrir lista “${listName}”`
          : language === 'en'
            ? `Open list “${listName}”`
            : `Ireki “${listName}” zerrenda`;
      await page.getByRole('link', { name: openListLabel }).click();
      await expect(page).toHaveURL(/\/listas\/[^/]+$/);
    }
  });

  test('muestra el aviso de error en los tres idiomas', async ({ page, context }) => {
    await loginSeeded(page, context);
    const missingListId = '00000000-0000-4000-8000-000000000000';

    let current: Language = 'es';
    for (const language of ['es', 'en', 'eu'] as const) {
      if (language !== current) {
        await page.getByLabel(LANGUAGE_LABEL[current]).selectOption(language);
        current = language;
      }
      await page.goto(`${APP_ORIGIN}/listas/${missingListId}`);
      await expect(page).toHaveURL(/\/listas$/);
      await expect(page.getByText(LIST_NOT_FOUND_TEXT[language])).toBeVisible();
    }
  });
});
