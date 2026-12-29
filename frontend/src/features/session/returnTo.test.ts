import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearReturnTo,
  consumeReturnTo,
  rememberReturnTo,
  RETURN_TO_STORAGE_KEY,
} from './returnTo';

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('returnTo', () => {
  it('guarda, consume y limpia la pantalla pedida', () => {
    rememberReturnTo('/listas?orden=reciente');

    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBe('/listas?orden=reciente');
    expect(consumeReturnTo()).toBe('/listas?orden=reciente');
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBeNull();

    rememberReturnTo('/listas');
    clearReturnTo();
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBeNull();
  });

  it('no rompe ni guarda nada si el almacenamiento de sesión lanza', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denegado', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denegado', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('denegado', 'SecurityError');
    });

    expect(() => rememberReturnTo('/listas')).not.toThrow();
    expect(consumeReturnTo()).toBeNull();
    expect(() => clearReturnTo()).not.toThrow();
  });
});
