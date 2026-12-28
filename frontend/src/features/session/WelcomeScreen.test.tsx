import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders';
import { problem } from '../../test/fixtures/http';
import {
  SESSION_USER,
  sessionOk,
  sessionUnauthenticated,
  stubFetch,
} from '../../test/fixtures/session';
import { stubMatchMedia } from '../../test/matchMedia';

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

afterEach(async () => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  const { changeLanguage } = await import('../../i18n');
  await changeLanguage('es');
});

describe('WelcomeScreen', () => {
  it('muestra la carga mientras se comprueba la sesión', async () => {
    let resolveSession: ((response: Response) => void) | undefined;
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return new Promise<Response>((resolve) => {
          resolveSession = resolve;
        });
      }
      return new Promise<Response>(() => {});
    });

    renderWithProviders({ initialEntries: ['/'] });

    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    expect(
      screen.queryByText('Inicia sesión para ver tus listas y tus productos'),
    ).not.toBeInTheDocument();

    resolveSession?.(sessionUnauthenticated());
    expect(
      await screen.findByText('Inicia sesión para ver tus listas y tus productos'),
    ).toBeInTheDocument();
  });

  it('muestra la invitación y el botón de inicio de sesión sin sesión', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    expect(
      await screen.findByText('Inicia sesión para ver tus listas y tus productos'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it('lleva el navegador al inicio de sesión del API Gateway', async () => {
    const assign = stubLocationAssign();
    const user = userEvent.setup();
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    await user.click(await screen.findByRole('button', { name: 'Iniciar sesión' }));

    expect(assign).toHaveBeenCalledWith('http://localhost:8080/oauth2/authorization/keycloak');
  });

  it.each([
    { matches: false, layout: 'móvil' },
    { matches: true, layout: 'escritorio' },
  ])(
    'muestra el error de comprobación de sesión con reintento e invitación en $layout',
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

      renderWithProviders({ initialEntries: ['/'] });

      expect(
        await screen.findByText('No se ha podido comprobar si hay una sesión abierta.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeInTheDocument();
      expect(
        screen.getByText('Inicia sesión para ver tus listas y tus productos'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
      expect(screen.queryByText(SESSION_USER.name)).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

      expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
      expect(
        screen.queryByText('No se ha podido comprobar si hay una sesión abierta.'),
      ).not.toBeInTheDocument();
      expect(attempts).toBe(2);
    },
  );

  it('muestra solo el aviso de sesión caducada cuando una operación devuelve 401 UNAUTHENTICATED', async () => {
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

    renderWithProviders({ initialEntries: ['/'] });

    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Por seguridad, tienes que volver a iniciar sesión. Lo que intentabas guardar no se ha guardado.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a iniciar sesión' })).toBeInTheDocument();
    expect(
      screen.queryByText('Inicia sesión para ver tus listas y tus productos'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Ana García')).not.toBeInTheDocument();
  });
});
