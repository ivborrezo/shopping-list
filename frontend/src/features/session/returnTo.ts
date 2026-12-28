export const RETURN_TO_STORAGE_KEY = 'shoppinglist.returnTo';

export function isInternalPath(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

export function rememberReturnTo(path: string): void {
  if (isInternalPath(path)) {
    sessionStorage.setItem(RETURN_TO_STORAGE_KEY, path);
  }
}

export function consumeReturnTo(): string | null {
  const value = sessionStorage.getItem(RETURN_TO_STORAGE_KEY);
  sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
  return isInternalPath(value) ? value : null;
}

export function clearReturnTo(): void {
  sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
}

export function currentLocationPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}
