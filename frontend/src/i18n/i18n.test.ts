import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n, {
  changeLanguage,
  detectInitialLanguage,
  FALLBACK_LANGUAGE,
  getCurrentLanguage,
  initI18n,
  LANGUAGE_STORAGE_KEY,
  resolveInitialLanguage,
  SUPPORTED_LANGUAGES,
} from '.';
import en from './locales/en.json';
import es from './locales/es.json';
import eu from './locales/eu.json';

function stubBrowserLanguage(language: string): void {
  Object.defineProperty(window.navigator, 'language', {
    configurable: true,
    value: language,
  });
}

describe('i18n', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resuelve el idioma guardado si es uno de los tres', () => {
    expect(detectInitialLanguage('es', 'en-US')).toBe('es');
    expect(detectInitialLanguage('en', 'eu-ES')).toBe('en');
    expect(detectInitialLanguage('eu', 'fr-FR')).toBe('eu');
  });

  it('usa el idioma del navegador si no hay uno guardado válido', () => {
    expect(detectInitialLanguage(null, 'es-ES')).toBe('es');
    expect(detectInitialLanguage('fr', 'eu-ES')).toBe('eu');
    expect(detectInitialLanguage(null, 'en-GB')).toBe('en');
  });

  it('cae en inglés si el navegador no es uno de los tres', () => {
    expect(detectInitialLanguage(null, 'fr-FR')).toBe(FALLBACK_LANGUAGE);
    expect(detectInitialLanguage(null, undefined)).toBe(FALLBACK_LANGUAGE);
  });

  it('lee la clave guardada en el navegador al resolver el idioma inicial', () => {
    stubBrowserLanguage('fr-FR');
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'eu');

    expect(resolveInitialLanguage()).toBe('eu');
  });

  it('escribe el idioma elegido, actualiza el idioma del documento y traduce', async () => {
    await initI18n('es');

    expect(document.documentElement.lang).toBe('es');
    expect(i18n.t('welcome.login')).toBe('Iniciar sesión');

    await changeLanguage('eu');

    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('eu');
    expect(document.documentElement.lang).toBe('eu');
    expect(getCurrentLanguage()).toBe('eu');
    expect(i18n.t('shell.section.lists')).toBe('Zerrendak');
  });

  it('mantiene las mismas claves con valores no vacíos en los tres idiomas', () => {
    const expectedKeys = Object.keys(es).sort();

    for (const locale of [es, en, eu]) {
      expect(Object.keys(locale).sort()).toEqual(expectedKeys);
      for (const [key, value] of Object.entries(locale)) {
        expect(value, key).toBeTypeOf('string');
        expect(value.trim(), key).not.toBe('');
      }
    }
    expect(SUPPORTED_LANGUAGES).toEqual(['es', 'en', 'eu']);
  });

  it('incluye las claves de catálogo, filtro y armazón en los tres idiomas', () => {
    const keys: Array<keyof typeof es> = [
      'catalog.title',
      'catalog.loading',
      'filter.searchLabel',
      'filter.searchPlaceholder',
      'filter.searchClear',
      'filter.searchSubmit',
      'filter.categoryLabel',
      'filter.categoryAll',
      'filter.categoryMore',
      'filter.categoryLoading',
      'filter.categoryDisabledHint',
      'filter.searchDisabledHint',
      'filter.noResults',
      'filter.loadMore',
      'filter.categoryError',
      'filter.loadError',
      'shell.section.products',
      'shell.products.catalog',
      'shell.panel.close',
    ];
    for (const locale of [es, en, eu]) {
      for (const key of keys) {
        expect(locale[key], key).toBeTypeOf('string');
        expect(locale[key].trim(), key).not.toBe('');
      }
    }
  });

  it('incluye las claves de productos propios, formulario y unidades en los tres idiomas', () => {
    const keys: Array<keyof typeof es> = [
      'common.dismissNotice',
      'shell.products.own',
      'catalog.createFromBase',
      'error.userProductNotFound',
      'error.baseProductInvalid',
      'unit.KG',
      'unit.G',
      'unit.L',
      'unit.ML',
      'unit.UNIT',
      'unit.DOZEN',
      'ownProducts.title',
      'ownProducts.new',
      'ownProducts.loading',
      'ownProducts.empty.title',
      'ownProducts.empty.filtered',
      'ownProducts.edit',
      'ownProducts.delete',
      'ownProducts.loadError',
      'ownProducts.deleteError',
      'ownProducts.deleteDialog.title',
      'ownProducts.deleteDialog.body',
      'ownProducts.deleteDialog.confirm',
      'ownProducts.deleteDialog.keep',
      'ownProducts.created',
      'ownProducts.created.open',
      'productForm.createTitle',
      'productForm.editTitle',
      'productForm.name',
      'productForm.description',
      'productForm.category',
      'productForm.categoryNone',
      'productForm.defaultUnit',
      'productForm.calories',
      'productForm.caloriesPer',
      'productForm.save',
      'productForm.cancel',
      'productForm.saveError',
      'productForm.discard.title',
      'productForm.discard.body',
      'productForm.discard.confirm',
      'productForm.discard.keep',
      'productForm.categoryUnavailable',
      'validation.name.required',
      'validation.name.maxLength',
      'validation.category.invalid',
      'validation.defaultUnit.required',
      'validation.caloriesPer.required',
      'validation.calories.integer',
    ];
    for (const locale of [es, en, eu]) {
      for (const key of keys) {
        expect(locale[key], key).toBeTypeOf('string');
        expect(locale[key].trim(), key).not.toBe('');
      }
    }
  });

  it('incluye las claves del detalle de lista, panel y errores de ítems en los tres idiomas', () => {
    const keys: Array<keyof typeof es> = [
      'lists.open',
      'listDetail.back',
      'listDetail.empty.title',
      'listDetail.empty.body',
      'listDetail.add.open',
      'listDetail.add.close',
      'listDetail.add.action',
      'listDetail.purchased.hide',
      'listDetail.purchased.show',
      'listDetail.item.toggle',
      'listDetail.item.purchased',
      'listDetail.item.pending',
      'listDetail.item.remove',
      'listDetail.loadError',
      'listDetail.item.toggleError',
      'listDetail.item.removeError',
      'error.itemNotFound',
      'error.itemAlreadyInList',
      'error.productUnavailable',
      'error.catalogUnavailable',
    ];
    for (const locale of [es, en, eu]) {
      for (const key of keys) {
        expect(locale[key], key).toBeTypeOf('string');
        expect(locale[key].trim(), key).not.toBe('');
      }
      expect(locale['listDetail.item.toggle']).toContain('{{nombre}}');
    }
  });

  it('traduce todos los códigos de error a claves con texto en los tres idiomas', async () => {
    const codes = [
      'UNAUTHENTICATED',
      'OWNER_MISMATCH',
      'ACCESS_DENIED',
      'RATE_LIMIT_EXCEEDED',
      'SERVICE_UNAVAILABLE',
      'PRODUCT_SERVICE_UNAVAILABLE',
      'VALIDATION_FAILED',
      'NAME_REQUIRED',
      'DEFAULT_UNIT_REQUIRED',
      'CALORIES_PER_REQUIRED',
      'INVALID_CATEGORY',
      'INVALID_BASE_PRODUCT',
      'INVALID_PRODUCT_REFERENCE',
      'DUPLICATE_LIST_ITEM',
      'LIST_NOT_FOUND',
      'LIST_ITEM_NOT_FOUND',
      'USER_PRODUCT_NOT_FOUND',
      'CATEGORY_NOT_FOUND',
      'INTERNAL_ERROR',
    ] as const;
    const { ERROR_MESSAGE_KEYS } = await import('../api/errors');
    const enValues = new Map<string, string>();
    for (const language of ['es', 'en', 'eu'] as const) {
      await initI18n(language);
      for (const code of codes) {
        const key = ERROR_MESSAGE_KEYS[code];
        expect(key, code).toBeDefined();
        const translated = i18n.t(key);
        expect(translated, `${language}:${code}`).not.toBe(key);
        expect(translated.trim(), `${language}:${code}`).not.toBe('');
        if (language === 'en') {
          enValues.set(code, translated);
        }
      }
    }
    await initI18n('es');
    expect(i18n.t('error.itemAlreadyInList')).toBe('Este producto ya está en la lista.');
    expect(i18n.t('error.forbidden')).not.toBe(enValues.get('OWNER_MISMATCH'));
  });

  it('muestra en inglés una clave ausente en el idioma activo', async () => {
    await initI18n('es');
    i18n.addResource('en', 'translation', 'test.fallbackOnly', 'Fallback in English');

    expect(i18n.t('test.fallbackOnly')).toBe('Fallback in English');
  });

  it('mantiene los nombres de idioma como endónimos idénticos en los tres locales', () => {
    // Los nombres de idioma se escriben en su propia lengua en todos los locales.
    const expected = {
      'language.es': 'Español',
      'language.en': 'English',
      'language.eu': 'Euskara',
    };

    for (const locale of [es, en, eu]) {
      expect(locale['language.es']).toBe(expected['language.es']);
      expect(locale['language.en']).toBe(expected['language.en']);
      expect(locale['language.eu']).toBe(expected['language.eu']);
    }
  });

  it('usa el idioma del navegador o el de reserva si leer el idioma guardado lanza', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denegado', 'SecurityError');
    });

    stubBrowserLanguage('eu-ES');
    expect(resolveInitialLanguage()).toBe('eu');

    stubBrowserLanguage('fr-FR');
    expect(resolveInitialLanguage()).toBe(FALLBACK_LANGUAGE);
  });

  it('cambia el idioma aunque escribir el idioma guardado lance', async () => {
    await initI18n('es');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denegado', 'SecurityError');
    });

    await expect(changeLanguage('eu')).resolves.toBeUndefined();

    expect(document.documentElement.lang).toBe('eu');
    expect(getCurrentLanguage()).toBe('eu');
    expect(i18n.t('shell.section.lists')).toBe('Zerrendak');
  });
});
