import { vi } from 'vitest';
import { json, problem } from './http';

export const SESSION_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ana García',
  email: 'ana@example.test',
};

export type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

export function stubFetch(handler: FetchHandler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(requestUrl(input), init),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function sessionOk(user: { id: string; name?: string; email?: string } = SESSION_USER) {
  return json({ user });
}

export function sessionUnauthenticated() {
  return problem({
    status: 401,
    code: 'UNAUTHENTICATED',
    correlationId: 'correlation-session',
  });
}

export function logoutOk(continueUrl = '/logout/continue?ticket=ticket-1') {
  return json({ continueUrl });
}
