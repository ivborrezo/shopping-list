import { beforeEach, describe, expect, it } from 'vitest';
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

  it('muestra en inglés una clave ausente en el idioma activo', async () => {
    await initI18n('es');
    i18n.addResource('en', 'translation', 'test.fallbackOnly', 'Fallback in English');

    expect(i18n.t('test.fallbackOnly')).toBe('Fallback in English');
  });
});
