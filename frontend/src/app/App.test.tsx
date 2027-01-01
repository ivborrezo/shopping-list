import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { sessionUnauthenticated, stubFetch } from '../test/fixtures/session';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('App', () => {
  it('monta la aplicación y muestra su contenido básico', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    render(<App />);

    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'ShoppingList' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });
});
