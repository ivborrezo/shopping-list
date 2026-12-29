import type { FieldError } from '../../api/errors';
import { CORRELATION_ID_HEADER } from '../../api/httpClient';

export function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return new Response(JSON.stringify(body), { ...init, headers });
}

export interface ProblemOptions {
  status: number;
  code?: string | null;
  title?: string;
  detail?: string;
  instance?: string;
  errors?: readonly FieldError[];
  correlationId?: string | null;
  headers?: HeadersInit;
}

export function problem({
  status,
  code,
  title = 'Error',
  detail = 'Error detail',
  instance = '/resource',
  errors,
  correlationId,
  headers,
}: ProblemOptions): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/problem+json');
  if (correlationId) {
    responseHeaders.set(CORRELATION_ID_HEADER, correlationId);
  }
  const body: Record<string, unknown> = {
    type: 'about:blank',
    title,
    status,
    detail,
    instance,
  };
  if (code !== undefined && code !== null) {
    body.code = code;
  }
  if (errors !== undefined) {
    body.errors = errors;
  }
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}
