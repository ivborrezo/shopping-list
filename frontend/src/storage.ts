export type StorageKind = 'local' | 'session';

function resolveStorage(kind: StorageKind): Storage {
  return kind === 'local' ? window.localStorage : window.sessionStorage;
}

export function readStoredItem(kind: StorageKind, key: string): string | null {
  try {
    return resolveStorage(kind).getItem(key);
  } catch {
    return null;
  }
}

export function writeStoredItem(kind: StorageKind, key: string, value: string): void {
  try {
    resolveStorage(kind).setItem(key, value);
  } catch {
    // Sin almacenamiento disponible se mantiene el estado en memoria.
  }
}

export function removeStoredItem(kind: StorageKind, key: string): void {
  try {
    resolveStorage(kind).removeItem(key);
  } catch {
    // Sin almacenamiento disponible no hay nada que limpiar.
  }
}
