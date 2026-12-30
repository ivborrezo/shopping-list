import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../i18n';
import { json, problem } from '../test/fixtures/http';
import { LIST_1, LIST_ITEM_MILK, shoppingList } from '../test/fixtures/lists';
import { ApiError, errorMessageKey } from './errors';
import { addListItem, deleteListItem, getList, setListItemPurchased } from './lists';

const FETCH_BASE = 'http://localhost:8080';

function setupFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function requestOf(fetchMock: ReturnType<typeof vi.fn>) {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return {
    url,
    method: init.method,
    headers: new Headers(init.headers),
    body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null,
  };
}

async function requireError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('La petición debía fallar');
}

describe('listas e ítems', () => {
  beforeEach(async () => {
    localStorage.clear();
    await changeLanguage('es');
    vi.unstubAllGlobals();
  });

  it('obtiene una lista con sus ítems', async () => {
    const list = shoppingList(LIST_1, [LIST_ITEM_MILK]);
    const fetchMock = setupFetch(json(list));

    const result = await getList(LIST_1.id);

    expect(result).toEqual(list);
    const request = requestOf(fetchMock);
    expect(request.url).toBe(`${FETCH_BASE}/lists/${LIST_1.id}`);
    expect(request.method).toBe('GET');
    expect(request.headers.get('Accept-Language')).toBe('es');
  });

  it('añade un ítem con el producto, su tipo y el idioma de la interfaz', async () => {
    await changeLanguage('eu');
    const fetchMock = setupFetch(json(LIST_ITEM_MILK, { status: 201 }));

    const result = await addListItem(LIST_1.id, LIST_ITEM_MILK.productId, 'BASE');

    expect(result).toEqual(LIST_ITEM_MILK);
    const request = requestOf(fetchMock);
    expect(request.url).toBe(`${FETCH_BASE}/lists/${LIST_1.id}/items`);
    expect(request.method).toBe('POST');
    expect(request.headers.get('Accept-Language')).toBe('eu');
    expect(request.headers.get('Content-Type')).toBe('application/json');
    expect(request.body).toEqual({
      productId: LIST_ITEM_MILK.productId,
      productType: 'BASE',
    });
  });

  it.each([true, false])(
    'actualiza el estado de compra del ítem con purchased a %s',
    async (purchased) => {
      const updated = { ...LIST_ITEM_MILK, purchased };
      const fetchMock = setupFetch(json(updated));

      const result = await setListItemPurchased(LIST_1.id, LIST_ITEM_MILK.id, purchased);

      expect(result).toEqual(updated);
      const request = requestOf(fetchMock);
      expect(request.url).toBe(`${FETCH_BASE}/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`);
      expect(request.method).toBe('PATCH');
      expect(request.body).toEqual({ purchased });
    },
  );

  it('quita un ítem de la lista', async () => {
    const fetchMock = setupFetch(new Response(null, { status: 204 }));

    await deleteListItem(LIST_1.id, LIST_ITEM_MILK.id);

    const request = requestOf(fetchMock);
    expect(request.url).toBe(`${FETCH_BASE}/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`);
    expect(request.method).toBe('DELETE');
    expect(request.body).toBeNull();
  });

  it.each([
    [400, 'INVALID_PRODUCT_REFERENCE', 'error.productUnavailable'],
    [409, 'DUPLICATE_LIST_ITEM', 'error.itemAlreadyInList'],
    [503, 'PRODUCT_SERVICE_UNAVAILABLE', 'error.catalogUnavailable'],
    [503, 'SERVICE_UNAVAILABLE', 'error.serviceUnavailable'],
    [404, 'LIST_NOT_FOUND', 'error.listNotFound'],
    [404, 'LIST_ITEM_NOT_FOUND', 'error.itemNotFound'],
    [403, 'OWNER_MISMATCH', 'error.forbidden'],
    [403, 'ACCESS_DENIED', 'error.forbidden'],
    [401, 'UNAUTHENTICATED', 'shell.sessionExpired.title'],
  ])('convierte %i %s en un error tipado con su clave %s', async (status, code, key) => {
    setupFetch(problem({ status, code, correlationId: 'correlacion-item' }));

    const error = await requireError(addListItem(LIST_1.id, LIST_ITEM_MILK.productId, 'BASE'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(status);
    expect(error.code).toBe(code);
    expect(error.correlationId).toBe('correlacion-item');
    expect(error.message).not.toContain('Error detail');
    expect(errorMessageKey(error)).toBe(key);
  });
});
