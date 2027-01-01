import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders';
import { expectNoAccessibilityViolations } from '../../test/a11y';
import {
  SESSION_USER,
  sessionOk,
  sessionUnauthenticated,
  stubFetch,
} from '../../test/fixtures/session';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('RouteNotFound', () => {
  it('muestra el aviso y enlaza a la Bienvenida sin sesión', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    const { container } = renderWithProviders({ initialEntries: ['/no-existe'] });

    expect(await screen.findByText('Esta página no existe.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Ir a mis listas' });
    expect(link).toHaveAttribute('href', '/');
    await expectNoAccessibilityViolations(container);

    const user = userEvent.setup();
    await user.click(link);

    expect(
      await screen.findByText('Inicia sesión para ver tus listas y tus productos'),
    ).toBeInTheDocument();
  });

  it('muestra el aviso y enlaza a Mis listas con sesión', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      return new Response(null, { status: 404 });
    });

    const { router } = renderWithProviders({ initialEntries: ['/no-existe'] });

    expect(await screen.findByText('Esta página no existe.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Ir a mis listas' });
    expect(link).toHaveAttribute('href', '/listas');

    const user = userEvent.setup();
    await user.click(link);

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/listas');
  });

  it('muestra la identidad no comprobada cuando la sesión está pendiente y permite reintentar', async () => {
    let attempts = 0;
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return sessionOk();
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/no-existe'] });

    expect(
      await screen.findByText('No se ha podido comprobar si hay una sesión abierta.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeInTheDocument();
    expect(screen.getByText('Esta página no existe.')).toBeInTheDocument();
    expect(screen.queryByText(SESSION_USER.name)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByText('Esta página no existe.')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByText('No se ha podido comprobar si hay una sesión abierta.'),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Ir a mis listas' })).toHaveAttribute(
      'href',
      '/listas',
    );
    expect(attempts).toBe(2);
  });
});
