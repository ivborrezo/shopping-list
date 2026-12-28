import { readStoredItem, removeStoredItem, writeStoredItem } from '../../storage';

export const RETURN_TO_STORAGE_KEY = 'shoppinglist.returnTo';

export function isInternalPath(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

export function rememberReturnTo(path: string): void {
  if (isInternalPath(path)) {
    writeStoredItem('session', RETURN_TO_STORAGE_KEY, path);
  }
}

export function consumeReturnTo(): string | null {
  const value = readStoredItem('session', RETURN_TO_STORAGE_KEY);
  removeStoredItem('session', RETURN_TO_STORAGE_KEY);
  return isInternalPath(value) ? value : null;
}

export function clearReturnTo(): void {
  removeStoredItem('session', RETURN_TO_STORAGE_KEY);
}

export function currentLocationPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}
