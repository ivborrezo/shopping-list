import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  changeLanguage,
  getCurrentLanguage,
  isSupportedLanguage,
  SUPPORTED_LANGUAGES,
} from '../i18n';

export function LanguageSelector() {
  const { t } = useTranslation();
  const selectId = useId();
  const currentLanguage = getCurrentLanguage();

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className="text-sm font-medium text-slate-700">
        {t('shell.language.label')}
      </label>
      <select
        id={selectId}
        value={currentLanguage}
        onChange={(event) => {
          const value = event.target.value;
          if (isSupportedLanguage(value)) {
            void changeLanguage(value);
          }
        }}
        className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900"
      >
        {SUPPORTED_LANGUAGES.map((language) => (
          <option key={language} value={language}>
            {t(`language.${language}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
