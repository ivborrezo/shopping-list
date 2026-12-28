import { describe, expect, it } from 'vitest';
import { resolveGatewayUrl } from './session';

describe('resolveGatewayUrl', () => {
  it('resuelve una ruta interna contra el origen del gateway', () => {
    expect(resolveGatewayUrl('/logout/continue?ticket=abc')).toBe(
      'http://localhost:8080/logout/continue?ticket=abc',
    );
  });

  it('usa el origen del gateway ante una URL absoluta', () => {
    expect(resolveGatewayUrl('https://otro-origen.example/salir')).toBe('http://localhost:8080/');
  });

  it('usa el origen del gateway ante una ruta que empieza por doble barra', () => {
    expect(resolveGatewayUrl('//otro-origen.example/salir')).toBe('http://localhost:8080/');
  });

  it('usa el origen del gateway ante una ruta vacía', () => {
    expect(resolveGatewayUrl('')).toBe('http://localhost:8080/');
  });
});
