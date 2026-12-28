import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders';
import { problem } from '../../test/fixtures/http';
import {
  logoutOk,
  sessionOk,
  sessionUnauthenticated,
  stubFetch,
} from '../../test/fixtures/session';
import { stubMatchMedia } from '../../test/matchMedia';
import { RETURN_TO_STORAGE_KEY } from './returnTo';

const originalLocation = window.location;

function stubLocationAssign() {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: {
      assign,
      href: originalLocation.href,
      origin: originalLocation.origin,
      pathname: originalLocation.pathname,
      search: originalLocation.search,
      hash: originalLocation.hash,
    },
  });
  return assign;
}

afterEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('SessionGuard', () => {
  it('con sesión en la raíz navega a Listas cuando no hay pantalla pedida', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      return new Response(null, { status: 404 });
    });

    const { router } = renderWithProviders({ initialEntries: ['/'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/listas');
  });

  it('con sesión consume y lleva a la pantalla interna pedida antes del login', async () => {
    sessionStorage.setItem(RETURN_TO_STORAGE_KEY, '/listas?orden=reciente');
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      return new Response(null, { status: 404 });
    });

    const { router } = renderWithProviders({ initialEntries: ['/'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/listas');
    expect(router.state.location.search).toBe('?orden=reciente');
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBeNull();
  });

  it('descarta una pantalla pedida no interna y vuelve a Listas', async () => {
    sessionStorage.setItem(RETURN_TO_STORAGE_KEY, '//evil.example/listas');
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      return new Response(null, { status: 404 });
    });

    const { router } = renderWithProviders({ initialEntries: ['/'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/listas');
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBeNull();
  });

  it.each([
    { matches: false, layout: 'móvil' },
    { matches: true, layout: 'escritorio' },
  ])(
    'en $layout muestra la identidad no comprobada en la ruta protegida y permite reintentar',
    async ({ matches }) => {
      stubMatchMedia(matches);
      const user = userEvent.setup();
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

      const { router } = renderWithProviders({ initialEntries: ['/listas'] });

      expect(
        await screen.findByText('No se ha podido comprobar si hay una sesión abierta.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Mis listas', hidden: true }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('Ana García')).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/listas');

      await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

      expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
      expect(
        screen.queryByText('No se ha podido comprobar si hay una sesión abierta.'),
      ).not.toBeInTheDocument();
      expect(attempts).toBe(2);
    },
  );

  it('un 401 en el arranque muestra la Bienvenida sin aviso de sesión caducada y guarda la pantalla pedida', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    const { router } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(
      await screen.findByText('Inicia sesión para ver tus listas y tus productos'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBe('/listas');
    expect(screen.queryByText('Tu sesión ha caducado')).not.toBeInTheDocument();
  });

  it('al cerrar sesión se consume la pantalla pedida, se limpia y se navega a la continuación del gateway', async () => {
    const assign = stubLocationAssign();
    const user = userEvent.setup();
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      if (url.endsWith('/logout') && init?.method === 'POST') {
        return logoutOk('/logout/continue?ticket=opaque-ticket');
      }
      return new Response(null, { status: 404 });
    });

    const { router } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    sessionStorage.setItem(RETURN_TO_STORAGE_KEY, '/listas?pendiente=1');

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(assign).toHaveBeenCalledWith(
      'http://localhost:8080/logout/continue?ticket=opaque-ticket',
    );
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBeNull();
    expect(
      await screen.findByText('Inicia sesión para ver tus listas y tus productos'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('un doble clic en cerrar sesión envía una única petición y refleja el estado pendiente', async () => {
    const assign = stubLocationAssign();
    const user = userEvent.setup();
    let logoutCalls = 0;
    let resolveLogout: ((response: Response) => void) | undefined;
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      if (url.endsWith('/logout') && init?.method === 'POST') {
        logoutCalls += 1;
        return new Promise<Response>((resolve) => {
          resolveLogout = resolve;
        });
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    sessionStorage.setItem(RETURN_TO_STORAGE_KEY, '/listas?pendiente=1');
    const logoutButton = screen.getByRole('button', { name: 'Cerrar sesión' });

    await user.dblClick(logoutButton);

    expect(logoutCalls).toBe(1);
    expect(logoutButton).toHaveAttribute('aria-disabled', 'true');
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBe('/listas?pendiente=1');
    expect(
      screen.queryByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).not.toBeInTheDocument();

    resolveLogout?.(logoutOk('/logout/continue?ticket=opaque-ticket'));

    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith(
        'http://localhost:8080/logout/continue?ticket=opaque-ticket',
      );
    });
    expect(logoutCalls).toBe(1);
    expect(sessionStorage.getItem(RETURN_TO_STORAGE_KEY)).toBeNull();
    expect(
      screen.queryByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).not.toBeInTheDocument();
  });

  it('un 401 en una operación retira los datos del usuario y muestra el aviso de sesión caducada', async () => {
    const user = userEvent.setup();
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      if (url.endsWith('/logout') && init?.method === 'POST') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return new Response(null, { status: 404 });
    });

    const { router } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(screen.getByText('Ana García')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Ana García')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Mis listas' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a iniciar sesión' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
