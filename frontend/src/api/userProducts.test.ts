import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../i18n';
import { BASE_PRODUCT_BREAD, BASE_PRODUCT_MILK, CATEGORY_DAIRY } from '../test/fixtures/catalog';
import { json, problem } from '../test/fixtures/http';
import { stubFetch } from '../test/fixtures/session';
import { ApiError } from './errors';
import { getCategoryById } from './catalog';
import type { BaseProduct, UserProduct, UserProductPage } from './types';
import {
  buildCreateUserProductRequest,
  buildUpdateUserProductRequest,
  createUserProduct,
  deleteUserProduct,
  formValuesFromBaseProduct,
  formValuesFromUserProduct,
  getUserProduct,
  getUserProducts,
  updateUserProduct,
  type UserProductFormValues,
} from './userProducts';

function abortableSignal(): AbortSignal {
  return new AbortController().signal;
}

const USER_PRODUCT_1: UserProduct = {
  id: '11111111-1111-4111-8111-111111111111',
  ownerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Leche entera',
  description: 'Leche de vaca entera, sin desnatar',
  categoryId: CATEGORY_DAIRY.id,
  basedOnBaseId: BASE_PRODUCT_MILK.id,
  defaultUnit: 'L',
  calories: 64,
  caloriesPer: 'ML',
  shareWithListMembers: false,
  shareWithFriends: false,
  isActive: true,
};

const USER_PRODUCT_PAGE: UserProductPage = {
  content: [USER_PRODUCT_1],
  page: 1,
  size: 20,
  totalElements: 21,
};

const BASE_PRODUCT_WITH_CALORIES: BaseProduct = {
  ...BASE_PRODUCT_MILK,
  calories: 64,
};

beforeEach(async () => {
  await changeLanguage('es');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await changeLanguage('es');
});

describe('user products api', () => {
  it('pide los productos propios con página, tamaño, categoría opcional y el idioma de la interfaz', async () => {
    await changeLanguage('eu');
    const fetchMock = stubFetch((url) => {
      expect(url).toBe('http://localhost:8080/user-products?page=1&size=20&categoryId=cat-1');
      return json(USER_PRODUCT_PAGE);
    });

    await expect(
      getUserProducts({
        page: 1,
        size: 20,
        signal: abortableSignal(),
        categoryId: 'cat-1',
      }),
    ).resolves.toEqual(USER_PRODUCT_PAGE);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get('Accept-Language')).toBe('eu');
    expect(init.credentials).toBe('include');
    expect(init.signal).toBeDefined();
  });

  it('omite la categoría cuando no hay filtro', async () => {
    const fetchMock = stubFetch(() => json(USER_PRODUCT_PAGE));

    await getUserProducts({ page: 0, size: 20, signal: abortableSignal() });

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe('/user-products');
    expect(url.searchParams.get('page')).toBe('0');
    expect(url.searchParams.get('size')).toBe('20');
    expect(url.searchParams.has('categoryId')).toBe(false);
  });

  it('obtiene un producto propio por su identificador', async () => {
    const fetchMock = stubFetch((url) => {
      expect(url).toBe(`http://localhost:8080/user-products/${USER_PRODUCT_1.id}`);
      return json(USER_PRODUCT_1);
    });

    await expect(getUserProduct(USER_PRODUCT_1.id)).resolves.toEqual(USER_PRODUCT_1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('GET');
  });

  it('obtiene una categoría por su identificador con el idioma de la interfaz', async () => {
    await changeLanguage('eu');
    const fetchMock = stubFetch((url) => {
      expect(url).toBe(`http://localhost:8080/categories/${CATEGORY_DAIRY.id}`);
      return json(CATEGORY_DAIRY);
    });

    await expect(
      getCategoryById(CATEGORY_DAIRY.id, { signal: abortableSignal() }),
    ).resolves.toEqual(CATEGORY_DAIRY);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get('Accept-Language')).toBe('eu');
  });

  it('crea un producto propio con el cuerpo recibido', async () => {
    const body = {
      name: 'Leche entera',
      description: null,
      categoryId: CATEGORY_DAIRY.id,
      basedOnBaseId: BASE_PRODUCT_MILK.id,
      defaultUnit: 'L' as const,
      calories: null,
      caloriesPer: 'ML' as const,
    };
    const fetchMock = stubFetch(() => json(USER_PRODUCT_1, { status: 201 }));

    await expect(createUserProduct(body)).resolves.toEqual(USER_PRODUCT_1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8080/user-products');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it('edita un producto propio con el cuerpo recibido', async () => {
    const body = {
      name: 'Mi leche',
      description: null,
      categoryId: null,
      calories: null,
    };
    const fetchMock = stubFetch(() => json({ ...USER_PRODUCT_1, ...body }));

    await expect(updateUserProduct(USER_PRODUCT_1.id, body)).resolves.toEqual({
      ...USER_PRODUCT_1,
      ...body,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`http://localhost:8080/user-products/${USER_PRODUCT_1.id}`);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it('borra un producto propio y acepta la respuesta sin contenido', async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));

    await expect(deleteUserProduct(USER_PRODUCT_1.id)).resolves.toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`http://localhost:8080/user-products/${USER_PRODUCT_1.id}`);
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });

  it('propaga los errores tipados sin reintentar', async () => {
    const fetchMock = stubFetch(() => problem({ status: 404, code: 'USER_PRODUCT_NOT_FOUND' }));

    await expect(getUserProduct('missing')).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof ApiError &&
        error.kind === 'http' &&
        error.status === 404 &&
        error.code === 'USER_PRODUCT_NOT_FOUND',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('user product request builders', () => {
  it('convierte un producto base o propio en valores de formulario', () => {
    expect(formValuesFromBaseProduct(BASE_PRODUCT_BREAD)).toEqual({
      name: 'Pan de molde',
      description: '',
      categoryId: BASE_PRODUCT_BREAD.categoryId,
      defaultUnit: 'UNIT',
      calories: null,
      caloriesPer: 'UNIT',
    });
    expect(formValuesFromUserProduct(USER_PRODUCT_1)).toEqual({
      name: 'Leche entera',
      description: 'Leche de vaca entera, sin desnatar',
      categoryId: CATEGORY_DAIRY.id,
      defaultUnit: 'L',
      calories: 64,
      caloriesPer: 'ML',
    });
  });

  it('construye el alta vacía con los datos rellenados y null en los opcionales vacíos', () => {
    const values: UserProductFormValues = {
      name: 'Pan de molde',
      description: '',
      categoryId: null,
      defaultUnit: 'UNIT',
      calories: null,
      caloriesPer: 'UNIT',
    };

    expect(buildCreateUserProductRequest(values)).toEqual({
      name: 'Pan de molde',
      description: null,
      categoryId: null,
      defaultUnit: 'UNIT',
      calories: null,
      caloriesPer: 'UNIT',
    });
  });

  it('construye el alta desde un producto base con todos los valores del formulario y basedOnBaseId', () => {
    const base = BASE_PRODUCT_WITH_CALORIES;
    const values = formValuesFromBaseProduct(base);

    expect(buildCreateUserProductRequest(values, base)).toEqual({
      basedOnBaseId: base.id,
      name: base.name,
      description: base.description,
      categoryId: base.categoryId,
      defaultUnit: base.defaultUnit,
      calories: base.calories,
      caloriesPer: base.caloriesPer,
    });
  });

  it('construye el alta desde un producto base con los valores editados y null en los vaciados', () => {
    const base = BASE_PRODUCT_WITH_CALORIES;
    const values: UserProductFormValues = {
      ...formValuesFromBaseProduct(base),
      name: 'Mi leche',
      description: '',
      categoryId: null,
      calories: null,
    };

    expect(buildCreateUserProductRequest(values, base)).toEqual({
      basedOnBaseId: base.id,
      name: 'Mi leche',
      description: null,
      categoryId: null,
      defaultUnit: base.defaultUnit,
      calories: null,
      caloriesPer: base.caloriesPer,
    });
  });

  it('construye la edición sin campos cuando no se toca nada', () => {
    const values = formValuesFromUserProduct(USER_PRODUCT_1);

    expect(buildUpdateUserProductRequest(values, USER_PRODUCT_1)).toEqual({});
  });

  it('equipara descripción vacía y null al comparar con el producto original', () => {
    const productWithoutDescription: UserProduct = {
      ...USER_PRODUCT_1,
      description: null,
    };
    const values: UserProductFormValues = {
      ...formValuesFromUserProduct(productWithoutDescription),
      description: '',
    };

    expect(buildUpdateUserProductRequest(values, productWithoutDescription)).toEqual({});
  });

  it('construye la edición con solo lo cambiado y null en los vaciados', () => {
    const values: UserProductFormValues = {
      ...formValuesFromUserProduct(USER_PRODUCT_1),
      name: 'Leche semidesnatada',
      description: '',
      categoryId: null,
      calories: null,
    };

    expect(buildUpdateUserProductRequest(values, USER_PRODUCT_1)).toEqual({
      name: 'Leche semidesnatada',
      description: null,
      categoryId: null,
      calories: null,
    });
  });
});
