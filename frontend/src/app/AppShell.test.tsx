import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../i18n';
import { expectNoAccessibilityViolations } from '../test/a11y';
import { problem } from '../test/fixtures/http';
import {
  SESSION_USER,
  sessionOk,
  sessionUnauthenticated,
  stubFetch,
} from '../test/fixtures/session';
import { renderWithProviders } from '../test/renderWithProviders';
import { stubMatchMedia } from '../test/matchMedia';

function sessionRoutes() {
  return (url: string, init?: RequestInit) => {
    if (url.endsWith('/session') && init?.method === 'GET') {
      return sessionOk();
    }
    return new Response(null, { status: 404 });
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  await changeLanguage('es');
});

describe('AppShell', () => {
  it('muestra el nombre del usuario y la opción de cerrar sesión', async () => {
    stubFetch(sessionRoutes());

    const { container } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(screen.getByText(SESSION_USER.name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(screen.queryByText(SESSION_USER.id)).not.toBeInTheDocument();
    await expectNoAccessibilityViolations(container);
  });

  it('sitúa el bloque de identidad antes del selector de idioma en el menú', async () => {
    stubFetch(sessionRoutes());

    renderWithProviders({ initialEntries: ['/listas'] });

    const identity = await screen.findByText(SESSION_USER.name);
    const language = screen.getByLabelText('Idioma');
    expect(
      identity.compareDocumentPosition(language) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('muestra el correo si el proveedor no aporta nombre', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk({ id: 'usuario-2', email: 'correo@example.test' });
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText('correo@example.test')).toBeInTheDocument();
  });

  it('muestra «Mi cuenta» si faltan nombre y correo', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk({ id: 'usuario-3' });
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText('Mi cuenta')).toBeInTheDocument();
  });

  it('sin sesión muestra los enlaces de registro y recuperación', async () => {
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    const { container } = renderWithProviders({ initialEntries: ['/'] });

    expect(
      await screen.findByText('Inicia sesión para ver tus listas y tus productos'),
    ).toBeInTheDocument();
    const registerUrl = new URL(
      screen.getByRole('link', { name: 'Crear cuenta' }).getAttribute('href') ?? '',
    );
    const recoveryUrl = new URL(
      screen.getByRole('link', { name: '¿Has olvidado tu contraseña?' }).getAttribute('href') ?? '',
    );
    expect(registerUrl.toString()).toContain(
      '/realms/shopping-list/protocol/openid-connect/registrations',
    );
    expect(recoveryUrl.toString()).toContain(
      '/realms/shopping-list/protocol/openid-connect/forgot-credentials',
    );
    for (const url of [registerUrl, recoveryUrl]) {
      expect(url.searchParams.get('client_id')).toBe('gateway-client');
      expect(url.searchParams.get('redirect_uri')).toBe(
        'http://localhost:8080/login/oauth2/code/keycloak',
      );
    }
    await expectNoAccessibilityViolations(container);
  });

  it('cambia el idioma de la interfaz, del documento y lo guarda', async () => {
    const user = userEvent.setup();
    stubFetch(sessionRoutes());

    renderWithProviders({ initialEntries: ['/listas'] });

    await screen.findByRole('heading', { name: 'Mis listas' });
    await user.selectOptions(screen.getByLabelText('Idioma'), 'eu');

    expect(await screen.findByText('Zerrendak')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('eu');
    expect(localStorage.getItem('shoppinglist.language')).toBe('eu');
    expect(screen.getByLabelText('Hizkuntza')).toHaveValue('eu');
  });

  it('muestra la identidad no comprobada y permite reintentar', async () => {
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
    expect(screen.queryByText(SESSION_USER.name)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByText(SESSION_USER.name)).toBeInTheDocument();
    expect(
      screen.queryByText('No se ha podido comprobar si hay una sesión abierta.'),
    ).not.toBeInTheDocument();
  });

  it('muestra el cierre de sesión fallido y la sesión caducada', async () => {
    const user = userEvent.setup();
    let logoutAttempts = 0;
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionOk();
      }
      if (url.endsWith('/logout') && init?.method === 'POST') {
        logoutAttempts += 1;
        if (logoutAttempts === 1) {
          return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
        }
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    await screen.findByRole('heading', { name: 'Mis listas' });
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(
      await screen.findByText('No se ha podido cerrar la sesión. Vuelve a intentarlo.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).not.toHaveAttribute(
      'aria-disabled',
    );
    expect(screen.getByText(SESSION_USER.name)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(SESSION_USER.name)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
  });

  it('en móvil abre el menú en un diálogo con foco atrapado, Escape y vuelta al botón', async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    await screen.findByText('Inicia sesión para ver tus listas y tus productos');
    expect(screen.queryByRole('complementary', { name: 'Menú' })).not.toBeInTheDocument();

    const openButton = screen.getByRole('button', { name: 'Abrir menú' });
    expect(openButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(openButton);

    const dialog = await screen.findByRole('dialog', { name: 'Menú' });
    expect(openButton).toHaveAccessibleName('Cerrar menú');
    expect(openButton).toHaveAttribute('aria-expanded', 'true');
    const closeButton = within(dialog).getByRole('button', { name: 'Cerrar menú' });
    expect(closeButton).toHaveFocus();
    await expectNoAccessibilityViolations(document.body);

    const languageSelect = within(dialog).getByLabelText('Idioma');
    languageSelect.focus();
    await user.tab();
    expect(closeButton).toHaveFocus();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
    expect(openButton).toHaveAccessibleName('Abrir menú');
    expect(openButton).toHaveAttribute('aria-expanded', 'false');
    expect(openButton).toHaveFocus();
  });

  it('en móvil abre el menú deslizando horizontalmente con puntero táctil y no con ratón', async () => {
    stubMatchMedia(false);
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    await screen.findByText('Inicia sesión para ver tus listas y tus productos');
    const main = screen.getByRole('main');
    expect(main).toHaveStyle({ touchAction: 'pan-y' });

    fireEvent.pointerDown(main, {
      pointerType: 'mouse',
      pointerId: 1,
      clientX: 40,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerMove(main, { pointerId: 1, clientX: 160, clientY: 85 });
    fireEvent.pointerUp(main, { pointerId: 1, clientX: 160, clientY: 85 });
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();

    fireEvent.pointerDown(main, {
      pointerType: 'touch',
      pointerId: 2,
      clientX: 40,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerMove(main, { pointerId: 2, clientX: 160, clientY: 85 });
    fireEvent.pointerUp(main, { pointerId: 2, clientX: 160, clientY: 85 });

    expect(await screen.findByRole('dialog', { name: 'Menú' })).toBeInTheDocument();
  });

  it('en móvil no abre el menú por debajo del umbral y reconoce el lápiz', async () => {
    stubMatchMedia(false);
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    await screen.findByText('Inicia sesión para ver tus listas y tus productos');
    const main = screen.getByRole('main');

    fireEvent.pointerDown(main, {
      pointerType: 'touch',
      pointerId: 3,
      clientX: 40,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerMove(main, { pointerId: 3, clientX: 70, clientY: 82 });
    fireEvent.pointerUp(main, { pointerId: 3, clientX: 70, clientY: 82 });
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();

    fireEvent.pointerDown(main, {
      pointerType: 'pen',
      pointerId: 4,
      clientX: 40,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerMove(main, { pointerId: 4, clientX: 120, clientY: 85 });
    fireEvent.pointerUp(main, { pointerId: 4, clientX: 120, clientY: 85 });

    expect(await screen.findByRole('dialog', { name: 'Menú' })).toBeInTheDocument();
  });

  it('en móvil no abre el menú con predominio vertical', async () => {
    stubMatchMedia(false);
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    await screen.findByText('Inicia sesión para ver tus listas y tus productos');
    const main = screen.getByRole('main');

    fireEvent.pointerDown(main, {
      pointerType: 'touch',
      pointerId: 5,
      clientX: 40,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerMove(main, { pointerId: 5, clientX: 160, clientY: 320 });
    fireEvent.pointerUp(main, { pointerId: 5, clientX: 160, clientY: 320 });

    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('en móvil cancela el gesto con pointercancel', async () => {
    stubMatchMedia(false);
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    await screen.findByText('Inicia sesión para ver tus listas y tus productos');
    const main = screen.getByRole('main');

    fireEvent.pointerDown(main, {
      pointerType: 'touch',
      pointerId: 6,
      clientX: 40,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerCancel(main, { pointerId: 6 });
    fireEvent.pointerMove(main, { pointerId: 6, clientX: 180, clientY: 85 });
    fireEvent.pointerUp(main, { pointerId: 6, clientX: 180, clientY: 85 });

    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('en escritorio recuerda el menú plegado y aplica el estado por defecto ante un valor no reconocido', async () => {
    stubMatchMedia(true);
    localStorage.setItem('shoppinglist.layout', 'collapsed');
    const user = userEvent.setup();
    stubFetch(sessionRoutes());

    const first = renderWithProviders({ initialEntries: ['/listas'] });

    await screen.findByRole('heading', { name: 'Mis listas' });
    expect(screen.queryByRole('complementary', { name: 'Menú' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));

    expect(await screen.findByRole('complementary', { name: 'Menú' })).toBeInTheDocument();
    await waitFor(() => {
      expect(localStorage.getItem('shoppinglist.layout')).toBe('expanded');
    });

    await user.click(screen.getByRole('button', { name: 'Cerrar menú' }));

    expect(screen.queryByRole('complementary', { name: 'Menú' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(localStorage.getItem('shoppinglist.layout')).toBe('collapsed');
    });

    first.unmount();
    localStorage.setItem('shoppinglist.layout', 'valor-desconocido');
    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('complementary', { name: 'Menú' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar menú' })).toBeInTheDocument();
  });

  it('en escritorio mantiene la disposición en memoria si el almacenamiento lanza', async () => {
    stubMatchMedia(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denegado', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denegado', 'SecurityError');
    });
    const user = userEvent.setup();
    stubFetch(sessionRoutes());

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('complementary', { name: 'Menú' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar menú' }));
    expect(screen.queryByRole('complementary', { name: 'Menú' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(await screen.findByRole('complementary', { name: 'Menú' })).toBeInTheDocument();
  });

  it('en móvil el menú parte siempre oculto aunque haya una disposición guardada', async () => {
    stubMatchMedia(false);
    localStorage.setItem('shoppinglist.layout', 'expanded');
    stubFetch((url, init) => {
      if (url.endsWith('/session') && init?.method === 'GET') {
        return sessionUnauthenticated();
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/'] });

    await screen.findByText('Inicia sesión para ver tus listas y tus productos');
    expect(screen.queryByRole('complementary', { name: 'Menú' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeInTheDocument();
  });
});
