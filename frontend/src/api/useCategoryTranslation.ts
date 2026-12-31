import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getCategoryById } from './catalog';
import type { Category } from './types';

export function useCategoryTranslation(
  category: Category | null,
  onTranslated: (category: Category) => void,
): void {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const previousLanguageRef = useRef(language);
  const categoryRef = useRef(category);
  const onTranslatedRef = useRef(onTranslated);

  useEffect(() => {
    categoryRef.current = category;
    onTranslatedRef.current = onTranslated;
  });

  useEffect(() => {
    const previousLanguage = previousLanguageRef.current;
    previousLanguageRef.current = language;
    if (previousLanguage === language) {
      return;
    }
    const currentCategory = categoryRef.current;
    if (currentCategory === null) {
      return;
    }
    const controller = new AbortController();
    let active = true;
    getCategoryById(currentCategory.id, { signal: controller.signal }).then(
      (translated) => {
        if (active && categoryRef.current?.id === currentCategory.id) {
          onTranslatedRef.current(translated);
        }
      },
      () => {},
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [language]);
}
