import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBaseProducts } from '../../api/catalog';
import type { BaseProduct, Category } from '../../api/types';
import { useCategoryTranslation } from '../../api/useCategoryTranslation';
import { usePagedList, type FetchPageParams } from '../../api/usePagedList';

export function useCatalog() {
  const { i18n } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  useCategoryTranslation(category, setCategory);
  const language = i18n.resolvedLanguage ?? i18n.language;

  const fetchPage = useCallback(
    (params: FetchPageParams) => {
      if (searchTerm !== '') {
        return getBaseProducts({ ...params, text: searchTerm });
      }
      if (category !== null) {
        return getBaseProducts({ ...params, categoryId: category.id });
      }
      return getBaseProducts(params);
    },
    [searchTerm, category],
  );

  const resetKey = `${language}|${searchTerm}|${category?.id ?? ''}`;
  const paged = usePagedList<BaseProduct>({ fetchPage, resetKey });
  const { reload, loadNextPage, items } = paged;

  const submitSearch = useCallback(() => {
    if (category !== null) {
      return;
    }
    const trimmed = searchInput.trim();
    if (trimmed === '') {
      return;
    }
    if (trimmed === searchTerm) {
      reload();
      return;
    }
    setSearchTerm(trimmed);
  }, [category, reload, searchInput, searchTerm]);

  const clearSearch = useCallback(() => {
    setSearchInput('');
    if (searchTerm !== '') {
      setSearchTerm('');
    }
  }, [searchTerm]);

  const selectCategory = useCallback((next: Category | null) => {
    setCategory(next);
  }, []);

  const retry = useCallback(() => {
    if (items.length === 0) {
      reload();
      return;
    }
    loadNextPage();
  }, [items.length, loadNextPage, reload]);

  const searchActive = searchInput.trim() !== '' || searchTerm !== '';
  const categoryDisabled = searchActive;
  const searchDisabled = category !== null;

  return {
    searchInput,
    setSearchInput,
    searchTerm,
    category,
    selectCategory,
    searchActive,
    categoryDisabled,
    searchDisabled,
    submitSearch,
    clearSearch,
    retry,
    ...paged,
    products: paged.items,
  };
}
