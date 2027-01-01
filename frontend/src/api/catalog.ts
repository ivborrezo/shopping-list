import { httpClient, type RequestOptions } from './httpClient';
import type { BaseProductPage, Category, CategoryPage } from './types';
import type { FetchPageParams } from './usePagedList';

export type CategoryQuery = FetchPageParams;

export type BaseProductFilterQuery =
  | { text: string; categoryId?: undefined }
  | { categoryId: string; text?: undefined }
  | { text?: undefined; categoryId?: undefined };

export type BaseProductQuery = FetchPageParams & BaseProductFilterQuery;

function pageQuery(page: number, size: number): URLSearchParams {
  return new URLSearchParams({
    page: String(page),
    size: String(size),
  });
}

export function getCategories({ page, size, signal }: CategoryQuery): Promise<CategoryPage> {
  return httpClient.get<CategoryPage>(`/categories?${pageQuery(page, size).toString()}`, {
    signal,
  });
}

export function getCategoryById(id: string, options: RequestOptions = {}): Promise<Category> {
  return httpClient.get<Category>(`/categories/${encodeURIComponent(id)}`, options);
}

export function getBaseProducts({
  page,
  size,
  signal,
  text,
  categoryId,
}: BaseProductQuery): Promise<BaseProductPage> {
  if (text !== undefined && categoryId !== undefined) {
    throw new Error('No se pueden combinar text y categoryId');
  }
  const query = pageQuery(page, size);
  if (text !== undefined && text !== '') {
    query.set('text', text);
  }
  if (categoryId !== undefined && categoryId !== '') {
    query.set('categoryId', categoryId);
  }
  return httpClient.get<BaseProductPage>(`/base-products?${query.toString()}`, { signal });
}
