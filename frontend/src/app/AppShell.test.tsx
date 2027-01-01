import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../i18n';
import { expectNoAccessibilityViolations } from '../test/a11y';
import { json, problem } from '../test/fixtures/http';
import { LIST_1, listPageResponse, shoppingList } from '../test/fixtures/lists';
import {
  SESSION_USER,
  sessionOk,
  sessionUnauthenticated,
  stubFetch,
} from '../test/fixtures/session';
import { renderWithProviders } from '../test/renderWithProviders';
import { stubMatchMedia } from '../test/matchMedia';

const DEFAULT_LAYOUT = JSON.stringify({ menu: 'expanded', panels: ['lists', 'products'] });
const COLLAPSED_LAYOUT = JSON.stringify({ menu: 'collapsed', panels: ['lists', 'products'] });

function emptyPage() {
  return json({ content: [], page: 0, size: 20, totalElements: 0 });
}

function sessionRoutes() {
  return (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    if (path === '/session' && method === 'GET') {
      return sessionOk();
    }
    if (
      (path === '/lists' || path === '/base-products' || path === '/user-products') &&
      method === 'GET'
    ) {
      return emptyPage();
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
    localStorage.setItem('shoppinglist.layout', COLLAPSED_LAYOUT);
    const user = userEvent.setup();
    stubFetch(sessionRoutes());

    const first = renderWithProviders({ initialEntries: ['/listas'] });

    await screen.findByRole('heading', { name: 'Mis listas' });
    expect(screen.queryByRole('complementary', { name: 'Menú' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));

    expect(await screen.findByRole('complementary', { name: 'Menú' })).toBeInTheDocument();
    await waitFor(() => {
      expect(localStorage.getItem('shoppinglist.layout')).toBe(DEFAULT_LAYOUT);
    });

    await user.click(screen.getByRole('button', { name: 'Cerrar menú' }));

    expect(screen.queryByRole('complementary', { name: 'Menú' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(localStorage.getItem('shoppinglist.layout')).toBe(COLLAPSED_LAYOUT);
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
    localStorage.setItem('shoppinglist.layout', DEFAULT_LAYOUT);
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

  it('en móvil muestra las dos secciones, subraya la actual y cambia de sección al pulsar y deslizar', async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    stubFetch(sessionRoutes());
    const { router } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    const listsButton = screen.getByRole('button', { name: 'Listas' });
    const productsButton = screen.getByRole('button', { name: 'Productos' });
    expect(listsButton).toHaveAttribute('aria-current', 'page');
    expect(listsButton).toHaveClass('underline');
    expect(productsButton).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('heading', { name: 'Catálogo base' })).not.toBeInTheDocument();

    await user.click(productsButton);

    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/catalogo');
    expect(productsButton).toHaveAttribute('aria-current', 'page');
    expect(productsButton).toHaveClass('underline');
    expect(screen.queryByRole('heading', { name: 'Mis listas' })).not.toBeInTheDocument();

    const main = screen.getByRole('main');
    fireEvent.pointerDown(main, {
      pointerType: 'touch',
      pointerId: 11,
      clientX: 60,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerMove(main, { pointerId: 11, clientX: 200, clientY: 85 });
    fireEvent.pointerUp(main, { pointerId: 11, clientX: 200, clientY: 85 });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/listas');

    fireEvent.pointerDown(main, {
      pointerType: 'touch',
      pointerId: 12,
      clientX: 200,
      clientY: 80,
      isPrimary: true,
    });
    fireEvent.pointerMove(main, { pointerId: 12, clientX: 60, clientY: 85 });
    fireEvent.pointerUp(main, { pointerId: 12, clientX: 60, clientY: 85 });

    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/catalogo');
  });

  it('en móvil cambia entre Catálogo base y Mis productos con el control de vistas', async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    stubFetch(sessionRoutes());
    const { router } = renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    const catalogLink = screen.getByRole('link', { name: 'Catálogo base' });
    const ownLink = screen.getByRole('link', { name: 'Mis productos' });
    expect(catalogLink).toHaveAttribute('aria-current', 'page');
    expect(ownLink).not.toHaveAttribute('aria-current');

    await user.click(ownLink);

    expect(await screen.findByRole('heading', { name: 'Mis productos' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/mis-productos');
    expect(screen.getByRole('link', { name: 'Mis productos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Catálogo base' })).not.toHaveAttribute('aria-current');

    await user.click(screen.getByRole('link', { name: 'Catálogo base' }));

    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/catalogo');
  });

  it('en escritorio cambia la vista del panel de Productos y conserva el de Listas', async () => {
    stubMatchMedia(true);
    const user = userEvent.setup();
    stubFetch(sessionRoutes());
    const { router } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Catálogo base' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(screen.getByRole('link', { name: 'Mis productos' }));

    expect(await screen.findByRole('heading', { name: 'Mis productos' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/mis-productos');
    expect(screen.getByRole('region', { name: 'Listas' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Productos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mis productos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Catálogo base' })).not.toHaveAttribute('aria-current');
  });

  it('en escritorio muestra los dos paneles, los cierra y siempre deja al menos uno abierto', async () => {
    stubMatchMedia(true);
    const user = userEvent.setup();
    stubFetch(sessionRoutes());

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('region', { name: 'Listas' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Productos' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Listas' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Productos' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(screen.getByRole('button', { name: 'Cerrar panel de Productos' }));

    expect(screen.queryByRole('region', { name: 'Productos' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Listas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Productos' })).not.toHaveAttribute('aria-current');
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('shoppinglist.layout') ?? 'null')).toEqual({
        menu: 'expanded',
        panels: ['lists'],
      });
    });

    await user.click(screen.getByRole('button', { name: 'Cerrar panel de Listas' }));

    expect(screen.queryByRole('region', { name: 'Listas' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Productos' })).toBeInTheDocument();
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('shoppinglist.layout') ?? 'null')).toEqual({
        menu: 'expanded',
        panels: ['products'],
      });
    });
  });

  it('en escritorio abre el panel cerrado al pulsar su sección en la barra superior', async () => {
    stubMatchMedia(true);
    localStorage.setItem(
      'shoppinglist.layout',
      JSON.stringify({ menu: 'expanded', panels: ['lists'] }),
    );
    const user = userEvent.setup();
    stubFetch(sessionRoutes());
    const { router } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Productos' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Productos' }));

    expect(await screen.findByRole('region', { name: 'Productos' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/catalogo');
  });

  it('en escritorio el detalle de lista oculta el otro panel y lo restaura al salir', async () => {
    stubMatchMedia(true);
    const user = userEvent.setup();
    stubFetch((url, init) => {
      const path = new URL(url).pathname;
      const method = init?.method ?? 'GET';
      if (path === '/session' && method === 'GET') {
        return sessionOk();
      }
      if (path === `/lists/${LIST_1.id}` && method === 'GET') {
        return json(shoppingList(LIST_1, []));
      }
      if (path === '/lists' && method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      if (
        (path === '/base-products' || path === '/user-products' || path === '/categories') &&
        method === 'GET'
      ) {
        return emptyPage();
      }
      return new Response(null, { status: 404 });
    });
    const { router } = renderWithProviders({
      initialEntries: [`/listas/${LIST_1.id}`],
    });

    expect(await screen.findByRole('heading', { name: LIST_1.name })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Listas' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Productos' })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('link', { name: 'Volver a mis listas' }));

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/listas');
    expect(await screen.findByRole('region', { name: 'Productos' })).toBeInTheDocument();
  });

  it('en escritorio oculta el otro panel al abrir un formulario de lista y lo restaura al cerrarlo', async () => {
    stubMatchMedia(true);
    const user = userEvent.setup();
    stubFetch(sessionRoutes());

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Productos' })).toBeInTheDocument();
    const newListButton = await screen.findByRole('button', { name: 'Nueva lista' });

    await user.click(newListButton);

    expect(await screen.findByRole('form', { name: 'Nueva lista' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Productos' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('region', { name: 'Listas' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('shoppinglist.layout') ?? 'null')).toEqual({
      menu: 'expanded',
      panels: ['lists', 'products'],
    });

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(await screen.findByRole('region', { name: 'Productos' })).toBeInTheDocument();
  });

  it('en escritorio los paneles y la barra superior son accesibles', async () => {
    stubMatchMedia(true);
    stubFetch(sessionRoutes());

    const { container } = renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();

    await expectNoAccessibilityViolations(container);
  });

  it.each([
    {
      path: '/productos/desconocida',
      layout: 'escritorio',
      matches: true,
    },
    {
      path: '/listas/desconocida/extra',
      layout: 'escritorio',
      matches: true,
    },
    {
      path: '/productos/desconocida',
      layout: 'móvil',
      matches: false,
    },
  ])(
    'en $layout la ruta desconocida $path muestra RouteNotFound sin pintar paneles',
    async ({ path, matches }) => {
      stubMatchMedia(matches);
      stubFetch(sessionRoutes());

      renderWithProviders({ initialEntries: [path] });

      expect(await screen.findByText('Esta página no existe.')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Listas' })).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Productos' })).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Catálogo base' })).not.toBeInTheDocument();
    },
  );

  it.each([
    JSON.stringify({ menu: 'desconocido', panels: ['lists', 'products'] }),
    JSON.stringify({ menu: 'expanded', panels: 'lists' }),
    JSON.stringify({ menu: 'expanded', panels: [] }),
    JSON.stringify({ menu: 'expanded', panels: ['productos'] }),
    JSON.stringify({ menu: 'expanded', panels: ['lists', 'lists'] }),
  ])(
    'en escritorio aplica la disposición por defecto ante un JSON con valores no reconocidos: %s',
    async (rawLayout) => {
      stubMatchMedia(true);
      localStorage.setItem('shoppinglist.layout', rawLayout);
      stubFetch(sessionRoutes());

      renderWithProviders({ initialEntries: ['/listas'] });

      expect(await screen.findByRole('complementary', { name: 'Menú' })).toBeInTheDocument();
      expect(await screen.findByRole('region', { name: 'Listas' })).toBeInTheDocument();
      expect(await screen.findByRole('region', { name: 'Productos' })).toBeInTheDocument();
      await waitFor(() => {
        expect(localStorage.getItem('shoppinglist.layout')).toBe(DEFAULT_LAYOUT);
      });
    },
  );

  it.each(['/productos', '/productos/'])(
    'en escritorio la ruta %s redirige al catálogo sin dejar el layout vacío',
    async (path) => {
      stubMatchMedia(true);
      stubFetch(sessionRoutes());

      const { router } = renderWithProviders({ initialEntries: [path] });

      expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/productos/catalogo');
      });
      expect(screen.getByRole('region', { name: 'Listas' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Productos' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Catálogo base' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    },
  );

  it.each(['/productos', '/productos/'])(
    'en móvil la ruta %s redirige al catálogo sin dejar el layout vacío',
    async (path) => {
      stubMatchMedia(false);
      stubFetch(sessionRoutes());

      const { router } = renderWithProviders({ initialEntries: [path] });

      expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/productos/catalogo');
      });
      expect(screen.getByRole('button', { name: 'Productos' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    },
  );

  it.each(['/listas/', '/productos/catalogo/'])(
    'en escritorio la ruta %s con barra final pinta los paneles de su sección',
    async (path) => {
      stubMatchMedia(true);
      stubFetch(sessionRoutes());

      renderWithProviders({ initialEntries: [path] });

      expect(await screen.findByRole('region', { name: 'Listas' })).toBeInTheDocument();
      expect(await screen.findByRole('region', { name: 'Productos' })).toBeInTheDocument();
      expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
      expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    },
  );

  it('en escritorio la ruta /productos/mis-productos/ con barra final pinta los paneles de su sección', async () => {
    stubMatchMedia(true);
    stubFetch(sessionRoutes());

    renderWithProviders({ initialEntries: ['/productos/mis-productos/'] });

    expect(await screen.findByRole('region', { name: 'Listas' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Productos' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Mis productos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mis productos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
