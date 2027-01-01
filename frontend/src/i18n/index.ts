import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { readStoredItem, writeStoredItem } from '../storage';
import en from './locales/en.json';
import es from './locales/es.json';
import eu from './locales/eu.json';

export const SUPPORTED_LANGUAGES = ['es', 'en', 'eu'] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const FALLBACK_LANGUAGE: SupportedLanguage = 'en';

export const LANGUAGE_STORAGE_KEY = 'shoppinglist.language';

export function isSupportedLanguage(value: string | null | undefined): value is SupportedLanguage {
  return value != null && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

export function detectInitialLanguage(
  storedLanguage: string | null,
  browserLanguage: string | null | undefined,
): SupportedLanguage {
  if (isSupportedLanguage(storedLanguage)) {
    return storedLanguage;
  }
  const browserBaseLanguage = browserLanguage?.toLowerCase().split('-')[0];
  if (isSupportedLanguage(browserBaseLanguage)) {
    return browserBaseLanguage;
  }
  return FALLBACK_LANGUAGE;
}

export function resolveInitialLanguage(): SupportedLanguage {
  return detectInitialLanguage(readStoredItem('local', LANGUAGE_STORAGE_KEY), navigator.language);
}

export function getCurrentLanguage(): SupportedLanguage {
  const language = i18n.resolvedLanguage ?? i18n.language;
  return isSupportedLanguage(language) ? language : resolveInitialLanguage();
}

function applyDocumentLanguage(language: SupportedLanguage): void {
  document.documentElement.lang = language;
}

export async function initI18n(
  language: SupportedLanguage = resolveInitialLanguage(),
): Promise<void> {
  await i18n.use(initReactI18next).init({
    resources: {
      es: { translation: es },
      en: { translation: en },
      eu: { translation: eu },
    },
    lng: language,
    fallbackLng: FALLBACK_LANGUAGE,
    supportedLngs: SUPPORTED_LANGUAGES,
    defaultNS: 'translation',
    keySeparator: false,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  applyDocumentLanguage(language);
}

export async function changeLanguage(language: SupportedLanguage): Promise<void> {
  writeStoredItem('local', LANGUAGE_STORAGE_KEY, language);
  applyDocumentLanguage(language);
  await i18n.changeLanguage(language);
}

export default i18n;
