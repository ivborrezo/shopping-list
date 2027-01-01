import { ApiError } from './errors';
import { httpClient } from './httpClient';
import type { LogoutResponse, SessionResponse, SessionUser } from './types';

function apiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  return configured ? configured.replace(/\/$/, '') : '';
}

function callbackUri(): string {
  return `${apiBaseUrl()}/login/oauth2/code/keycloak`;
}

function providerPageUrl(pageUrl: string | undefined): string {
  if (!pageUrl) {
    return '';
  }
  const url = new URL(pageUrl);
  url.searchParams.set('client_id', import.meta.env.VITE_OIDC_CLIENT_ID ?? '');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid');
  url.searchParams.set('redirect_uri', callbackUri());
  return url.toString();
}

export function isUnauthenticated(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    error.kind === 'http' &&
    error.status === 401 &&
    error.code === 'UNAUTHENTICATED'
  );
}

export function loginUrl(): string {
  return `${apiBaseUrl()}/oauth2/authorization/keycloak`;
}

export function registrationUrl(): string {
  return providerPageUrl(import.meta.env.VITE_OIDC_REGISTRATION_URL);
}

export function recoveryUrl(): string {
  return providerPageUrl(import.meta.env.VITE_OIDC_RECOVERY_URL);
}

export function resolveGatewayUrl(continueUrl: string): string {
  const base = `${(apiBaseUrl() || window.location.origin).replace(/\/$/, '')}/`;
  const isInternalPath = continueUrl.startsWith('/') && !continueUrl.startsWith('//');
  return new URL(isInternalPath ? continueUrl : '/', base).toString();
}

export async function getSession(signal?: AbortSignal): Promise<SessionUser> {
  const response = await httpClient.get<SessionResponse>('/session', { signal });
  return response.user;
}

export async function logout(): Promise<LogoutResponse> {
  return httpClient.post<LogoutResponse>('/logout');
}
