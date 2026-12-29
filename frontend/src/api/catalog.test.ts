import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../i18n';
import { ApiError } from './errors';
import { getBaseProducts, getCategories } from './catalog';
import { hasMorePages } from './pagination';
import type { BaseProductPage, CategoryPage } from './types';
import { stubFetch } from '../test/fixtures/session';

function abortableSignal(): AbortSignal {
  return new AbortController().signal;
}

const CATEGORY_PAGE: CategoryPage = {
  content: [{ id: 'cat-1', code: 'dairy', name: 'Lácteos', isActive: true }],
  page: 0,
  size: 20,
  totalElements: 1,
};

const BASE_PRODUCT_PAGE: BaseProductPage = {
  content: [
    {
      id: 'product-1',
      code: 'whole_milk',
      categoryId: 'cat-1',
      defaultUnit: 'L',
      calories: null,
      caloriesPer: 'ML',
      isActive: true,
      name: 'Leche entera',
      description: null,
    },
  ],
  page: 0,
  size: 20,
  totalElements: 1,
};

beforeEach(async () => {
  await changeLanguage('es');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await changeLanguage('es');
});

describe('catalog api', () => {
  it('pide las categorías con página, tamaño y el idioma de la interfaz', async () => {
    await changeLanguage('eu');
    const fetchMock = stubFetch((url) => {
      expect(url).toBe('http://localhost:8080/categories?page=1&size=20');
      return new Response(JSON.stringify(CATEGORY_PAGE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await expect(getCategories({ page: 1, size: 20, signal: abortableSignal() })).resolves.toEqual(
      CATEGORY_PAGE,
    );

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get('Accept-Language')).toBe('eu');
    expect(init.credentials).toBe('include');
    expect(init.signal).toBeDefined();
  });

  it('pide los productos base por texto sin enviar categoría', async () => {
    const fetchMock = stubFetch(() => {
      return new Response(JSON.stringify(BASE_PRODUCT_PAGE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await expect(
      getBaseProducts({ page: 0, size: 20, signal: abortableSignal(), text: 'leche' }),
    ).resolves.toEqual(BASE_PRODUCT_PAGE);

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe('/base-products');
    expect(url.searchParams.get('page')).toBe('0');
    expect(url.searchParams.get('size')).toBe('20');
    expect(url.searchParams.get('text')).toBe('leche');
    expect(url.searchParams.has('categoryId')).toBe(false);
  });

  it('pide los productos base por categoría sin enviar texto', async () => {
    const fetchMock = stubFetch(() => {
      return new Response(JSON.stringify(BASE_PRODUCT_PAGE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await getBaseProducts({
      page: 2,
      size: 20,
      signal: abortableSignal(),
      categoryId: 'cat-1',
    });

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe('/base-products');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('size')).toBe('20');
    expect(url.searchParams.get('categoryId')).toBe('cat-1');
    expect(url.searchParams.has('text')).toBe(false);
  });

  it('pide los productos base sin filtros cuando no hay texto ni categoría', async () => {
    const fetchMock = stubFetch(() => {
      return new Response(JSON.stringify(BASE_PRODUCT_PAGE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await getBaseProducts({ page: 0, size: 20, signal: abortableSignal() });

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.searchParams.has('text')).toBe(false);
    expect(url.searchParams.has('categoryId')).toBe(false);
  });

  it('no reintenta automáticamente cuando una lectura falla', async () => {
    const fetchMock = stubFetch(
      () =>
        new Response(JSON.stringify({ code: 'SERVICE_UNAVAILABLE' }), {
          status: 503,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
    );

    await expect(
      getBaseProducts({ page: 0, size: 20, signal: abortableSignal() }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('calcula si quedan páginas con page, size y totalElements', () => {
    expect(hasMorePages({ page: 0, size: 20, totalElements: 30 })).toBe(true);
    expect(hasMorePages({ page: 1, size: 20, totalElements: 30 })).toBe(false);
    expect(hasMorePages({ page: 0, size: 20, totalElements: 20 })).toBe(false);
    expect(hasMorePages({ page: 0, size: 20, totalElements: 21 })).toBe(true);
    expect(hasMorePages({ page: 0, size: 20, totalElements: 0 })).toBe(false);
  });
});
