import { getCurrentLanguage } from '../i18n';
import { ApiError, type FieldError } from './errors';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export const CORRELATION_ID_HEADER = 'X-Correlation-Id';

export const CSRF_COOKIE_NAME = 'XSRF-TOKEN';

export const CSRF_HEADER_NAME = 'X-XSRF-TOKEN';

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface HttpClientConfig {
  baseUrl: string;
  getLanguage?: () => string;
  fetchFn?: typeof fetch;
  generateCorrelationId?: () => string;
  readCookie?: (name: string) => string | null;
}

interface InternalRequestOptions extends RequestOptions {
  body?: unknown;
}

function readCookieFromDocument(name: string): string | null {
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const entry = part.trim();
    if (!entry.startsWith(prefix)) {
      continue;
    }
    const value = entry.slice(prefix.length);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

function newCorrelationId(): string {
  return crypto.randomUUID();
}

function isMutation(method: HttpMethod): boolean {
  return method === 'POST' || method === 'PATCH' || method === 'DELETE';
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function readJsonFieldErrors(value: unknown): FieldError[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const fieldErrors: FieldError[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const record = item as Record<string, unknown>;
    if (typeof record.field !== 'string') {
      continue;
    }
    fieldErrors.push({
      field: record.field,
      code: typeof record.code === 'string' ? record.code : '',
      message: typeof record.message === 'string' ? record.message : '',
    });
  }
  return fieldErrors;
}

function readCorrelationId(response: Response): string | null {
  const value = response.headers.get(CORRELATION_ID_HEADER);
  return value !== null && value.trim() !== '' ? value : null;
}

export class HttpClient {
  private readonly baseUrl: string;

  private readonly getLanguage: () => string;

  private readonly fetchFn: typeof fetch;

  private readonly generateCorrelationId: () => string;

  private readonly readCookie: (name: string) => string | null;

  constructor(config: HttpClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.getLanguage = config.getLanguage ?? getCurrentLanguage;
    this.fetchFn = config.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.generateCorrelationId = config.generateCorrelationId ?? newCorrelationId;
    this.readCookie = config.readCookie ?? readCookieFromDocument;
  }

  get<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return this.request<T>(path, 'GET', options);
  }

  post<T = void>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
    return this.request<T>(path, 'POST', { ...options, body });
  }

  patch<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
    return this.request<T>(path, 'PATCH', { ...options, body });
  }

  delete(path: string, options: RequestOptions = {}): Promise<void> {
    return this.request<void>(path, 'DELETE', options);
  }

  request<T>(path: string, method: HttpMethod, options: InternalRequestOptions = {}): Promise<T> {
    const correlationId = this.generateCorrelationId();
    const headers = new Headers();
    headers.set('Accept', 'application/json');
    headers.set('Accept-Language', this.getLanguage());
    headers.set(CORRELATION_ID_HEADER, correlationId);
    if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }
    if (isMutation(method)) {
      const csrfToken = this.readCookie(CSRF_COOKIE_NAME);
      if (csrfToken) {
        headers.set(CSRF_HEADER_NAME, csrfToken);
      }
    }

    return this.send<T>(path, method, headers, options, correlationId);
  }

  private async send<T>(
    path: string,
    method: HttpMethod,
    headers: Headers,
    options: InternalRequestOptions,
    correlationId: string,
  ): Promise<T> {
    const init: RequestInit = {
      method,
      credentials: 'include',
      headers,
      signal: options.signal,
    };
    if (options.body !== undefined) {
      init.body = JSON.stringify(options.body);
    }

    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, init);
    } catch (error) {
      if (isAbortError(error)) {
        throw error;
      }
      throw ApiError.network();
    }

    if (!response.ok) {
      throw await this.errorFromResponse(response);
    }

    if (response.status === 204) {
      return undefined as T;
    }
    const text = await this.readResponseText(response);
    if (!text) {
      return undefined as T;
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError({
        kind: 'http',
        status: response.status,
        code: null,
        correlationId: readCorrelationId(response) ?? correlationId,
      });
    }
  }

  private async readResponseText(response: Response): Promise<string> {
    try {
      return await response.text();
    } catch {
      throw ApiError.network();
    }
  }

  private async errorFromResponse(response: Response): Promise<ApiError> {
    let body: unknown = null;
    try {
      const text = await response.text();
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = null;
        }
      }
    } catch {
      return ApiError.network();
    }

    const record =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
    const code = record !== null && typeof record.code === 'string' ? record.code : null;
    const fieldErrors = record !== null ? readJsonFieldErrors(record.errors) : [];
    const correlationId = readCorrelationId(response);

    return new ApiError({
      kind: 'http',
      status: response.status,
      code,
      fieldErrors,
      correlationId,
    });
  }
}

export function createHttpClient(config: HttpClientConfig): HttpClient {
  return new HttpClient(config);
}

export const httpClient = createHttpClient({
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? '',
});
