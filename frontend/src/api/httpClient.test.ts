import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage, initI18n } from '../i18n';
import { json, problem } from '../test/fixtures/http';
import { ApiError, ERROR_MESSAGE_KEYS, errorMessageKey, showsCorrelationId } from './errors';
import {
  CORRELATION_ID_HEADER,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  createHttpClient,
} from './httpClient';
import { DEFAULT_PAGE_SIZE, hasMorePages } from './pagination';
import type { SessionResponse } from './types';

const BASE_URL = 'http://api.test';

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function captureError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('La petición debía fallar');
}

function requestHeaders(call: readonly unknown[] | undefined): Headers {
  const init = call?.[1] as RequestInit | undefined;
  return new Headers(init?.headers);
}

describe('HttpClient', () => {
  beforeAll(async () => {
    await initI18n('es');
  });

  beforeEach(async () => {
    localStorage.clear();
    document.cookie = `${CSRF_COOKIE_NAME}=; Max-Age=0; path=/`;
    await changeLanguage('es');
  });

  it('envía credenciales, idioma y correlación nueva en cada petición', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(json({ user: { id: 'usuario-1' } }));
    fetchMock.mockResolvedValueOnce(json({ user: { id: 'usuario-2' } }));
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-token-123; path=/`;

    const first = await client.get<SessionResponse>('/session');
    await changeLanguage('eu');
    await client.get<SessionResponse>('/session');

    expect(first).toEqual({ user: { id: 'usuario-1' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE_URL}/session`);
    const firstInit = fetchMock.mock.calls[0]?.[1];
    expect(firstInit?.method).toBe('GET');
    expect(firstInit?.credentials).toBe('include');
    const firstHeaders = requestHeaders(fetchMock.mock.calls[0]);
    expect(firstHeaders.get('Accept-Language')).toBe('es');
    expect(firstHeaders.get('X-Correlation-Id')).toMatch(UUID_V4_PATTERN);
    expect(firstHeaders.get(CSRF_HEADER_NAME)).toBeNull();
    const secondHeaders = requestHeaders(fetchMock.mock.calls[1]);
    expect(secondHeaders.get('Accept-Language')).toBe('eu');
    expect(secondHeaders.get('X-Correlation-Id')).toMatch(UUID_V4_PATTERN);
    expect(secondHeaders.get('X-Correlation-Id')).not.toBe(firstHeaders.get('X-Correlation-Id'));
  });

  it('añade el token anti-CSRF de la cookie en escrituras y serializa el cuerpo', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return json({ ok: true });
    });
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-token-123; path=/`;

    await client.post('/logout');
    await client.post('/lists', { name: 'Compra' });
    await client.patch('/lists/1', { name: 'Nueva' });
    await client.delete('/lists/1');

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls.map((call) => (call[1] as RequestInit).method)).toEqual([
      'POST',
      'POST',
      'PATCH',
      'DELETE',
    ]);
    for (const call of fetchMock.mock.calls) {
      const init = call[1] as RequestInit;
      const headers = requestHeaders(call);
      expect(init.credentials).toBe('include');
      expect(headers.get(CSRF_HEADER_NAME)).toBe('csrf-token-123');
      expect(headers.get(CORRELATION_ID_HEADER)).toMatch(UUID_V4_PATTERN);
    }
    const postWithBody = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(postWithBody.body).toBe('{"name":"Compra"}');
    expect(requestHeaders(fetchMock.mock.calls[1]).get('Content-Type')).toBe('application/json');
    expect(requestHeaders(fetchMock.mock.calls[0]).get('Content-Type')).toBeNull();
  });

  it('mapea cada código conocido a su clave de mensaje', async () => {
    const expected = {
      UNAUTHENTICATED: { status: 401, key: 'shell.sessionExpired.title', showId: false },
      OWNER_MISMATCH: { status: 403, key: 'error.forbidden', showId: false },
      ACCESS_DENIED: { status: 403, key: 'error.forbidden', showId: false },
      RATE_LIMIT_EXCEEDED: { status: 429, key: 'error.rateLimit', showId: false },
      SERVICE_UNAVAILABLE: { status: 503, key: 'error.serviceUnavailable', showId: false },
      PRODUCT_SERVICE_UNAVAILABLE: {
        status: 503,
        key: 'error.catalogUnavailable',
        showId: false,
      },
      VALIDATION_FAILED: { status: 400, key: 'error.validation', showId: false },
      NAME_REQUIRED: { status: 400, key: 'validation.name.required', showId: false },
      DEFAULT_UNIT_REQUIRED: {
        status: 400,
        key: 'validation.defaultUnit.required',
        showId: false,
      },
      CALORIES_PER_REQUIRED: {
        status: 400,
        key: 'validation.caloriesPer.required',
        showId: false,
      },
      INVALID_CATEGORY: { status: 400, key: 'validation.category.invalid', showId: false },
      INVALID_BASE_PRODUCT: { status: 400, key: 'error.baseProductInvalid', showId: false },
      INVALID_PRODUCT_REFERENCE: { status: 400, key: 'error.productUnavailable', showId: false },
      DUPLICATE_LIST_ITEM: { status: 409, key: 'error.itemAlreadyInList', showId: false },
      LIST_NOT_FOUND: { status: 404, key: 'error.listNotFound', showId: false },
      LIST_ITEM_NOT_FOUND: { status: 404, key: 'error.itemNotFound', showId: false },
      USER_PRODUCT_NOT_FOUND: { status: 404, key: 'error.userProductNotFound', showId: false },
      CATEGORY_NOT_FOUND: { status: 404, key: 'productForm.categoryUnavailable', showId: false },
      INTERNAL_ERROR: { status: 500, key: 'error.generic', showId: true },
    };
    expect(ERROR_MESSAGE_KEYS).toEqual({
      UNAUTHENTICATED: 'shell.sessionExpired.title',
      OWNER_MISMATCH: 'error.forbidden',
      ACCESS_DENIED: 'error.forbidden',
      RATE_LIMIT_EXCEEDED: 'error.rateLimit',
      SERVICE_UNAVAILABLE: 'error.serviceUnavailable',
      PRODUCT_SERVICE_UNAVAILABLE: 'error.catalogUnavailable',
      VALIDATION_FAILED: 'error.validation',
      NAME_REQUIRED: 'validation.name.required',
      DEFAULT_UNIT_REQUIRED: 'validation.defaultUnit.required',
      CALORIES_PER_REQUIRED: 'validation.caloriesPer.required',
      INVALID_CATEGORY: 'validation.category.invalid',
      INVALID_BASE_PRODUCT: 'error.baseProductInvalid',
      INVALID_PRODUCT_REFERENCE: 'error.productUnavailable',
      DUPLICATE_LIST_ITEM: 'error.itemAlreadyInList',
      LIST_NOT_FOUND: 'error.listNotFound',
      LIST_ITEM_NOT_FOUND: 'error.itemNotFound',
      USER_PRODUCT_NOT_FOUND: 'error.userProductNotFound',
      CATEGORY_NOT_FOUND: 'productForm.categoryUnavailable',
      INTERNAL_ERROR: 'error.generic',
    });

    const fetchMock = vi.fn<typeof fetch>();
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    for (const [code, mapping] of Object.entries(expected)) {
      fetchMock.mockResolvedValueOnce(
        problem({ status: mapping.status, code, correlationId: 'correlacion-1' }),
      );

      const error = await captureError(client.get('/recurso'));

      expect(error.code).toBe(code);
      expect(error.status).toBe(mapping.status);
      expect(error.correlationId).toBe('correlacion-1');
      expect(error.fieldErrors).toEqual([]);
      expect(errorMessageKey(error)).toBe(mapping.key);
      expect(showsCorrelationId(error)).toBe(mapping.showId);
    }
  });

  it('el aviso de error usa el código e ignora el texto del servidor', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(
      problem({
        status: 409,
        code: 'DUPLICATE_LIST_ITEM',
        detail: 'internal server text that must never be shown',
        title: 'server title',
        correlationId: 'correlacion-409',
      }),
    );
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    const error = await captureError(client.post('/lists/1/items', { productId: 'p' }));

    expect(error.code).toBe('DUPLICATE_LIST_ITEM');
    expect(error.message).not.toContain('internal server text');
    expect(errorMessageKey(error)).toBe('error.itemAlreadyInList');
    expect(showsCorrelationId(error)).toBe(false);
  });

  it('conserva los errores por campo de una respuesta de validación', async () => {
    const fieldErrors = [
      { field: 'name', code: 'Size', message: 'size must be between 1 and 128' },
    ];
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValue(
      problem({
        status: 400,
        code: 'VALIDATION_FAILED',
        errors: fieldErrors,
        correlationId: 'correlacion-validacion',
      }),
    );
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    const error = await captureError(client.patch('/lists/1', { name: 'a'.repeat(129) }));

    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.fieldErrors).toEqual(fieldErrors);
    expect(error.correlationId).toBe('correlacion-validacion');
    expect(errorMessageKey(error)).toBe('error.validation');
    expect(showsCorrelationId(error)).toBe(false);
  });

  it('muestra error genérico con correlación para códigos desconocidos o sin código', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(
      problem({ status: 409, code: 'UNKNOWN_CODE', correlationId: 'correlacion-desconocida' }),
    );
    fetchMock.mockResolvedValueOnce(
      new Response('sin cuerpo json', {
        status: 502,
        headers: { 'Content-Type': 'text/plain', [CORRELATION_ID_HEADER]: 'correlacion-502' },
      }),
    );
    fetchMock.mockResolvedValueOnce(new Response('sin cuerpo', { status: 500 }));
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    const unknownCode = await captureError(client.get('/recurso'));
    expect(unknownCode.code).toBe('UNKNOWN_CODE');
    expect(unknownCode.status).toBe(409);
    expect(unknownCode.correlationId).toBe('correlacion-desconocida');
    expect(errorMessageKey(unknownCode)).toBe('error.generic');
    expect(showsCorrelationId(unknownCode)).toBe(true);

    const withoutJson = await captureError(client.get('/recurso'));
    expect(withoutJson.code).toBeNull();
    expect(withoutJson.status).toBe(502);
    expect(withoutJson.correlationId).toBe('correlacion-502');
    expect(errorMessageKey(withoutJson)).toBe('error.generic');
    expect(showsCorrelationId(withoutJson)).toBe(true);

    const withoutCorrelation = await captureError(client.get('/recurso'));
    expect(withoutCorrelation.code).toBeNull();
    expect(withoutCorrelation.correlationId).toBeNull();
    expect(errorMessageKey(withoutCorrelation)).toBe('error.generic');
    expect(showsCorrelationId(withoutCorrelation)).toBe(false);
  });

  it('trata un fallo de red o una respuesta ilegible como error de red sin correlación', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    const error = await captureError(client.get('/session'));

    expect(error.kind).toBe('network');
    expect(error.status).toBeNull();
    expect(error.code).toBeNull();
    expect(error.fieldErrors).toEqual([]);
    expect(error.correlationId).toBeNull();
    expect(errorMessageKey(error)).toBe('error.network');
    expect(showsCorrelationId(error)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('trata una respuesta que el navegador no deja leer como error de red sin correlación', async () => {
    const unreadable = {
      ok: false,
      status: 0,
      headers: new Headers(),
      text: () => Promise.reject(new TypeError('Failed to fetch')),
    } as unknown as Response;
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(unreadable);
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    const error = await captureError(client.get('/session'));

    expect(error.kind).toBe('network');
    expect(error.status).toBeNull();
    expect(error.code).toBeNull();
    expect(error.correlationId).toBeNull();
    expect(errorMessageKey(error)).toBe('error.network');
    expect(showsCorrelationId(error)).toBe(false);
  });

  it('no confunde propiedades heredadas de Object con códigos conocidos', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(
      problem({ status: 500, code: 'toString', correlationId: 'correlacion-heredada' }),
    );
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    const error = await captureError(client.get('/recurso'));

    expect(error.code).toBe('toString');
    expect(errorMessageKey(error)).toBe('error.generic');
    expect(showsCorrelationId(error)).toBe(true);
  });

  it('no reutiliza la correlación generada por el cliente si una respuesta 2xx no trae JSON válido', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(new Response('sin json', { status: 200 }));
    fetchMock.mockResolvedValueOnce(
      new Response('sin json', {
        status: 200,
        headers: { [CORRELATION_ID_HEADER]: 'correlacion-respuesta' },
      }),
    );
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    const withoutHeader = await captureError(client.get('/recurso'));
    expect(withoutHeader.status).toBe(200);
    expect(withoutHeader.code).toBeNull();
    expect(withoutHeader.correlationId).toBeNull();

    const withHeader = await captureError(client.get('/recurso'));
    expect(withHeader.correlationId).toBe('correlacion-respuesta');
  });

  it('no reintenta una escritura que falla', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValue(
      problem({ status: 503, code: 'SERVICE_UNAVAILABLE', correlationId: 'correlacion-503' }),
    );
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    await captureError(client.post('/lists', { name: 'Compra' }));
    await captureError(client.patch('/lists/1', { name: 'Nueva' }));
    await captureError(client.delete('/lists/1'));

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('propaga la cancelación de la petición', async () => {
    const abortError = new DOMException('Aborted', 'AbortError');
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockRejectedValue(abortError);
    const client = createHttpClient({ baseUrl: BASE_URL, fetchFn: fetchMock });

    await expect(client.get('/lists')).rejects.toBe(abortError);
  });
});

describe('paginación', () => {
  it('calcula si quedan páginas con page, size y totalElements', () => {
    expect(DEFAULT_PAGE_SIZE).toBe(20);
    expect(hasMorePages({ page: 0, size: 20, totalElements: 0 })).toBe(false);
    expect(hasMorePages({ page: 0, size: 20, totalElements: 20 })).toBe(false);
    expect(hasMorePages({ page: 0, size: 20, totalElements: 21 })).toBe(true);
    expect(hasMorePages({ page: 1, size: 20, totalElements: 21 })).toBe(false);
    expect(hasMorePages({ page: 1, size: 20, totalElements: 40 })).toBe(false);
    expect(hasMorePages({ page: 1, size: 20, totalElements: 41 })).toBe(true);
  });
});
