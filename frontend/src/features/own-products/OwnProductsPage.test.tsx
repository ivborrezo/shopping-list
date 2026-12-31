import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../../i18n';
import { expectNoAccessibilityViolations } from '../../test/a11y';
import { CATEGORY_BAKERY, CATEGORY_DAIRY, categoryPageResponse } from '../../test/fixtures/catalog';
import { json, problem } from '../../test/fixtures/http';
import { listPageResponse } from '../../test/fixtures/lists';
import { sessionOk, stubFetch } from '../../test/fixtures/session';
import {
  USER_PRODUCT_BREAD,
  USER_PRODUCT_MILK,
  makeUserProduct,
  userProductPageResponse,
} from '../../test/fixtures/userProducts';
import { renderWithProviders } from '../../test/renderWithProviders';

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;

function ownProductsFetch(handler: Handler) {
  return stubFetch((rawUrl, init) => {
    const url = new URL(rawUrl);
    const requestInit = init ?? {};
    const method = requestInit.method ?? 'GET';
    if (url.pathname === '/session' && method === 'GET') {
      return sessionOk();
    }
    if (url.pathname === '/lists' && method === 'GET') {
      return listPageResponse([]);
    }
    const handled = handler(url, requestInit);
    if (handled !== undefined) {
      return handled;
    }
    if (url.pathname === '/categories' && method === 'GET') {
      return categoryPageResponse([CATEGORY_DAIRY, CATEGORY_BAKERY]);
    }
    return new Response(null, { status: 404 });
  });
}

function listRequests(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls
    .filter((call) => {
      const url = new URL(String(call[0]));
      const init = (call[1] ?? {}) as RequestInit;
      return url.pathname === '/user-products' && (init.method ?? 'GET') === 'GET';
    })
    .map((call) => new URL(String(call[0])));
}

function deleteRequests(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter((call) => {
    const url = new URL(String(call[0]));
    const init = (call[1] ?? {}) as RequestInit;
    return url.pathname.startsWith('/user-products/') && init.method === 'DELETE';
  });
}

afterEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  await changeLanguage('es');
});

describe('OwnProductsPage', () => {
  it('muestra la carga, pide la primera página de 20 y permite crear un producto', async () => {
    let resolveProducts: ((response: Response) => void) | undefined;
    const fetchMock = ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return new Promise<Response>((resolve) => {
          resolveProducts = resolve;
        });
      }
      return undefined;
    });

    const { container } = renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByRole('heading', { name: 'Mis productos' })).toBeInTheDocument();
    expect(screen.getByText('Cargando tus productos…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo producto' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Buscar por nombre')).not.toBeInTheDocument();

    const requests = await waitFor(() => {
      const found = listRequests(fetchMock);
      expect(found).toHaveLength(1);
      return found;
    });
    expect(requests[0]?.searchParams.get('page')).toBe('0');
    expect(requests[0]?.searchParams.get('size')).toBe('20');
    expect(requests[0]?.searchParams.has('categoryId')).toBe(false);
    expect(requests[0]?.searchParams.has('text')).toBe(false);

    resolveProducts?.(userProductPageResponse([USER_PRODUCT_MILK, USER_PRODUCT_BREAD]));

    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(screen.getByText(USER_PRODUCT_BREAD.name)).toBeInTheDocument();
    expect(screen.queryByText('Cargando tus productos…')).not.toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('l')).toBeInTheDocument();
    expect(within(items[1]!).getByText('unidad')).toBeInTheDocument();
    await expectNoAccessibilityViolations(container);
  });

  it('lista solo los productos activos', async () => {
    const inactiveProduct = {
      ...USER_PRODUCT_BREAD,
      id: 'producto-inactivo',
      name: 'Producto inactivo',
      isActive: false,
    };
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([USER_PRODUCT_MILK, inactiveProduct]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(screen.queryByText(inactiveProduct.name)).not.toBeInTheDocument();
  });

  it('muestra el estado vacío cuando no hay productos propios', async () => {
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([]);
      }
      return undefined;
    });

    const { container } = renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText('Todavía no tienes productos propios')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo producto' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    await expectNoAccessibilityViolations(container);
  });

  it('filtra por categoría sin búsqueda por texto y muestra el vacío con filtro', async () => {
    const user = userEvent.setup();
    const fetchMock = ownProductsFetch((url, init) => {
      if (url.pathname !== '/user-products' || init.method !== 'GET') {
        return undefined;
      }
      const categoryId = url.searchParams.get('categoryId');
      if (categoryId === CATEGORY_DAIRY.id) {
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      if (categoryId === CATEGORY_BAKERY.id) {
        return userProductPageResponse([]);
      }
      return userProductPageResponse([USER_PRODUCT_MILK, USER_PRODUCT_BREAD]);
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText(USER_PRODUCT_BREAD.name)).toBeInTheDocument();
    expect(screen.queryByLabelText('Buscar por nombre')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Lácteos' }));

    await waitFor(() => {
      expect(screen.queryByText(USER_PRODUCT_BREAD.name)).not.toBeInTheDocument();
    });
    expect(screen.getByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    const dairyRequest = listRequests(fetchMock)[1]!;
    expect(dairyRequest.searchParams.get('categoryId')).toBe(CATEGORY_DAIRY.id);
    expect(dairyRequest.searchParams.get('page')).toBe('0');
    expect(dairyRequest.searchParams.has('text')).toBe(false);
    expect(
      screen.queryByText('No tienes productos propios en esta categoría'),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Categoría: Lácteos' }));
    const reopened = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(reopened).findByRole('radio', { name: 'Panadería' }));

    expect(
      await screen.findByText('No tienes productos propios en esta categoría'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo producto' })).toBeInTheDocument();
    const bakeryRequest = listRequests(fetchMock)[2]!;
    expect(bakeryRequest.searchParams.get('categoryId')).toBe(CATEGORY_BAKERY.id);

    await user.click(screen.getByRole('button', { name: 'Categoría: Panadería' }));
    const reopenedAgain = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(
      await within(reopenedAgain).findByRole('radio', { name: 'Todas las categorías' }),
    );

    expect(await screen.findByText(USER_PRODUCT_BREAD.name)).toBeInTheDocument();
    expect(listRequests(fetchMock)[3]?.searchParams.has('categoryId')).toBe(false);
  });

  it('carga la página siguiente, conserva lo visible y mantiene el foco', async () => {
    const user = userEvent.setup();
    const page0 = Array.from({ length: 20 }, (_, index) => makeUserProduct(index + 1));
    let resolveSecondPage: ((response: Response) => void) | undefined;
    const fetchMock = ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return userProductPageResponse(page0, { page: 0, size: 20, totalElements: 21 });
        }
        if (page === 1) {
          return new Promise<Response>((resolve) => {
            resolveSecondPage = resolve;
          });
        }
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText('Producto propio 1')).toBeInTheDocument();
    const loadMore = screen.getByRole('button', { name: 'Cargar más resultados' });
    await user.click(loadMore);

    expect(loadMore).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Cargando…')).toBeInTheDocument();

    resolveSecondPage?.(
      userProductPageResponse([makeUserProduct(21)], {
        page: 1,
        size: 20,
        totalElements: 21,
      }),
    );

    expect(await screen.findByText('Producto propio 21')).toBeInTheDocument();
    expect(screen.getByText('Producto propio 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Producto propio 21').closest('li')).toHaveFocus();
    });
    const requests = listRequests(fetchMock);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.searchParams.get('page')).toBe('1');
    expect(requests[1]?.searchParams.get('size')).toBe('20');
  });

  it('muestra el error de carga por código con reintento manual y sin peticiones automáticas', async () => {
    const user = userEvent.setup();
    let calls = 0;
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        calls += 1;
        if (calls === 1) {
          return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
        }
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(
      await screen.findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('No se han podido cargar tus productos.')).not.toBeInTheDocument();
    expect(calls).toBe(1);

    const heading = screen.getByRole('heading', { name: 'Mis productos' });
    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(heading).toHaveFocus();
    expect(calls).toBe(2);
  });

  it('muestra el error de la página siguiente junto al botón y permite reintentar', async () => {
    const user = userEvent.setup();
    const page0 = Array.from({ length: 20 }, (_, index) => makeUserProduct(index + 1));
    let pageOneCalls = 0;
    ownProductsFetch((url, init) => {
      if (url.pathname !== '/user-products' || init.method !== 'GET') {
        return undefined;
      }
      const page = Number(url.searchParams.get('page'));
      if (page === 0) {
        return userProductPageResponse(page0, { page: 0, size: 20, totalElements: 21 });
      }
      if (page === 1) {
        pageOneCalls += 1;
        if (pageOneCalls === 1) {
          return problem({ status: 500, code: 'INTERNAL_ERROR', correlationId: 'correlacion-500' });
        }
        return userProductPageResponse([makeUserProduct(21)], {
          page: 1,
          size: 20,
          totalElements: 21,
        });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    expect(await screen.findByText('Producto propio 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));

    expect(
      await screen.findByText('Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Identificador del error: correlacion-500')).toBeInTheDocument();
    expect(screen.getByText('Producto propio 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    expect(pageOneCalls).toBe(1);

    const retry = screen.getByRole('button', { name: 'Volver a intentar' });
    await waitFor(() => {
      expect(retry).toHaveFocus();
    });
    await user.click(retry);

    expect(await screen.findByText('Producto propio 21')).toBeInTheDocument();
    expect(pageOneCalls).toBe(2);
  });

  it('abre el diálogo de borrado, atrapa el foco, cierra con Escape y solo borra al confirmar', async () => {
    const user = userEvent.setup();
    let deleteCalls = 0;
    let deleted = false;
    const fetchMock = ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse(
          deleted ? [USER_PRODUCT_BREAD] : [USER_PRODUCT_MILK, USER_PRODUCT_BREAD],
        );
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'DELETE') {
        deleteCalls += 1;
        deleted = true;
        return new Response(null, { status: 204 });
      }
      return undefined;
    });

    const { container } = renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();

    const deleteButton = screen.getByRole('button', {
      name: 'Borrar producto “Leche de casa”',
    });
    await user.click(deleteButton);

    let dialog = await screen.findByRole('dialog', { name: '¿Borrar “Leche de casa”?' });
    expect(
      within(dialog).getByText(
        'Este producto se borrará de tus productos propios. Esta acción no se puede deshacer.',
      ),
    ).toBeInTheDocument();
    expect(deleteCalls).toBe(0);
    const cancelButton = within(dialog).getByRole('button', { name: 'No borrar' });
    const confirmButton = within(dialog).getByRole('button', { name: 'Borrar producto' });
    expect(cancelButton).toHaveFocus();
    await expectNoAccessibilityViolations(container);

    confirmButton.focus();
    await user.tab();
    expect(cancelButton).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteButton).toHaveFocus();
    expect(deleteCalls).toBe(0);

    await user.click(deleteButton);
    dialog = await screen.findByRole('dialog', { name: '¿Borrar “Leche de casa”?' });
    await user.click(within(dialog).getByRole('button', { name: 'No borrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteCalls).toBe(0);

    await user.click(deleteButton);
    dialog = await screen.findByRole('dialog', { name: '¿Borrar “Leche de casa”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar producto' }));

    await waitFor(() => {
      expect(deleteCalls).toBe(1);
    });
    expect(screen.queryByText(USER_PRODUCT_MILK.name)).not.toBeInTheDocument();
    expect(await screen.findByText(USER_PRODUCT_BREAD.name)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteRequests(fetchMock)).toHaveLength(1);
    await waitFor(() => {
      expect(listRequests(fetchMock)).toHaveLength(2);
    });
    expect(listRequests(fetchMock)[1]?.searchParams.get('page')).toBe('0');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Mis productos' })).toHaveFocus();
    });
  });

  it('mantiene la paginación coherente tras borrar un producto con más de una página', async () => {
    const user = userEvent.setup();
    const products = Array.from({ length: 21 }, (_, index) => makeUserProduct(index + 1));
    let deleted = false;
    const fetchMock = ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        const current = deleted
          ? products.filter((product) => product.id !== products[0]!.id)
          : products;
        const page = Number(url.searchParams.get('page'));
        const size = Number(url.searchParams.get('size'));
        return userProductPageResponse(current.slice(page * size, page * size + size), {
          page,
          size,
          totalElements: current.length,
        });
      }
      if (url.pathname === `/user-products/${products[0]!.id}` && init.method === 'DELETE') {
        deleted = true;
        return new Response(null, { status: 204 });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText('Producto propio 1')).toBeInTheDocument();
    expect(screen.queryByText('Producto propio 21')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cargar más resultados' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Borrar producto “Producto propio 1”' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Borrar “Producto propio 1”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar producto' }));

    expect(await screen.findByText('Producto propio 21')).toBeInTheDocument();
    expect(screen.queryByText('Producto propio 1')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(listRequests(fetchMock)).toHaveLength(2);
    });
    const reloadRequest = listRequests(fetchMock)[1]!;
    expect(reloadRequest.searchParams.get('page')).toBe('0');
    expect(reloadRequest.searchParams.get('size')).toBe('20');
  });

  it('actualiza el nombre de la categoría seleccionada al cambiar de idioma', async () => {
    const user = userEvent.setup();
    ownProductsFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === '/user-products' && method === 'GET') {
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && method === 'GET') {
        const language = new Headers(init.headers).get('Accept-Language');
        return json({ ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Lácteos' }));
    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();

    await changeLanguage('en');

    expect(await screen.findByRole('button', { name: 'Category: Dairy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Category: Lácteos' })).not.toBeInTheDocument();
  });

  it.each(['OWNER_MISMATCH', 'ACCESS_DENIED'])(
    'muestra el aviso de permiso al borrar con %s y conserva el producto',
    async (code) => {
      const user = userEvent.setup();
      let deleteCalls = 0;
      ownProductsFetch((url, init) => {
        if (url.pathname === '/user-products' && init.method === 'GET') {
          return userProductPageResponse([USER_PRODUCT_MILK]);
        }
        if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'DELETE') {
          deleteCalls += 1;
          return problem({ status: 403, code });
        }
        return undefined;
      });

      renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
      expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Borrar producto “Leche de casa”' }));
      const dialog = await screen.findByRole('dialog', { name: '¿Borrar “Leche de casa”?' });
      await user.click(within(dialog).getByRole('button', { name: 'Borrar producto' }));

      expect(
        await within(dialog).findByText(
          'No puedes realizar esta operación porque no tienes permiso.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
      expect(deleteCalls).toBe(1);

      await user.click(within(dialog).getByRole('button', { name: 'No borrar' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );

  it('muestra el error de borrado junto al diálogo y permite reintentar desde él', async () => {
    const user = userEvent.setup();
    let deleteCalls = 0;
    let deleted = false;
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse(deleted ? [] : [USER_PRODUCT_MILK]);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'DELETE') {
        deleteCalls += 1;
        if (deleteCalls === 1) {
          return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
        }
        deleted = true;
        return new Response(null, { status: 204 });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Borrar producto “Leche de casa”' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Borrar “Leche de casa”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar producto' }));

    expect(
      await within(dialog).findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(deleteCalls).toBe(1);

    await user.click(within(dialog).getByRole('button', { name: 'Borrar producto' }));

    await waitFor(() => {
      expect(deleteCalls).toBe(2);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(USER_PRODUCT_MILK.name)).not.toBeInTheDocument();
    expect(await screen.findByText('Todavía no tienes productos propios')).toBeInTheDocument();
  });

  it('muestra el aviso de producto ya no existe, retira la fila y recarga el listado', async () => {
    const user = userEvent.setup();
    let removed = false;
    const fetchMock = ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse(
          removed ? [USER_PRODUCT_BREAD] : [USER_PRODUCT_MILK, USER_PRODUCT_BREAD],
        );
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'DELETE') {
        removed = true;
        return problem({ status: 404, code: 'USER_PRODUCT_NOT_FOUND' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Borrar producto “Leche de casa”' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Borrar “Leche de casa”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar producto' }));

    expect(
      await within(dialog).findByText(
        'No se ha encontrado el producto propio. Puede que se haya borrado.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(USER_PRODUCT_MILK.name)).not.toBeInTheDocument();
    expect(await screen.findByText(USER_PRODUCT_BREAD.name)).toBeInTheDocument();
    await waitFor(() => {
      expect(listRequests(fetchMock)).toHaveLength(2);
    });
    expect(listRequests(fetchMock)[1]?.searchParams.get('page')).toBe('0');

    await user.click(within(dialog).getByRole('button', { name: 'No borrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Mis productos' })).toHaveFocus();
    });
  });

  it('muestra el aviso de producto creado con su nombre y el enlace para abrirlo', async () => {
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      return undefined;
    });

    const { container } = renderWithProviders({
      initialEntries: [
        {
          pathname: '/productos/mis-productos',
          state: {
            createdProduct: { id: USER_PRODUCT_BREAD.id, name: USER_PRODUCT_BREAD.name },
          },
        },
      ],
    });

    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    const noticeText = await screen.findByText('Producto propio “Pan casero” creado.');
    const notice = noticeText.closest('[role="status"]');
    expect(notice).not.toBeNull();
    expect(notice).toHaveAttribute('aria-live', 'polite');
    const openLink = within(notice as HTMLElement).getByRole('link', { name: 'Ver producto' });
    expect(openLink).toHaveAttribute('href', `/productos/mis-productos/${USER_PRODUCT_BREAD.id}`);
    await expectNoAccessibilityViolations(container);
  });

  it('muestra el aviso de producto no encontrado y permite cerrarlo sin recargar el listado', async () => {
    const user = userEvent.setup();
    const fetchMock = ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([]);
      }
      return undefined;
    });
    const { router } = renderWithProviders({
      initialEntries: [
        {
          pathname: '/productos/mis-productos',
          state: { notice: { messageKey: 'error.userProductNotFound' } },
        },
      ],
    });

    const noticeText = await screen.findByText(
      'No se ha encontrado el producto propio. Puede que se haya borrado.',
    );
    expect(noticeText.closest('[role="alert"]')).not.toBeNull();
    await waitFor(() => {
      expect(listRequests(fetchMock)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));

    expect(
      screen.queryByText('No se ha encontrado el producto propio. Puede que se haya borrado.'),
    ).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/mis-productos');
    expect(listRequests(fetchMock)).toHaveLength(1);
  });

  it('abre el formulario de alta y el de edición en sus direcciones', async () => {
    const user = userEvent.setup();
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      return undefined;
    });

    const first = renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    await screen.findByText(USER_PRODUCT_MILK.name);
    await user.click(screen.getByRole('button', { name: 'Nuevo producto' }));
    await waitFor(() => {
      expect(first.router.state.location.pathname).toBe('/productos/mis-productos/nuevo');
    });
    first.unmount();

    const second = renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar “Leche de casa”' }));
    await waitFor(() => {
      expect(second.router.state.location.pathname).toBe(
        `/productos/mis-productos/${USER_PRODUCT_MILK.id}`,
      );
    });
  });

  it('muestra los textos en inglés y el aviso de límite de peticiones sin reintentar automáticamente', async () => {
    await changeLanguage('en');
    let calls = 0;
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        calls += 1;
        if (calls === 1) {
          return problem({
            status: 429,
            code: 'RATE_LIMIT_EXCEEDED',
            detail: 'server detail that must be hidden',
          });
        }
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByRole('heading', { name: 'My products' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New product' })).toBeInTheDocument();
    expect(
      await screen.findByText(
        'You have made too many requests in a short time. Wait a moment and try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('server detail that must be hidden')).not.toBeInTheDocument();
    expect(screen.queryByText(/Error ID:/)).not.toBeInTheDocument();
    expect(calls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('muestra el aviso de error de red al cargar sin identificador de correlación', async () => {
    let calls = 0;
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        calls += 1;
        if (calls === 1) {
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(
      await screen.findByText(
        'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Identificador del error:/)).not.toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('un 401 al cargar los productos muestra la sesión caducada', async () => {
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Cargando tus productos…')).not.toBeInTheDocument();
  });

  it('un 401 al borrar retira los datos y muestra la sesión caducada', async () => {
    const user = userEvent.setup();
    let deleteCalls = 0;
    ownProductsFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'DELETE') {
        deleteCalls += 1;
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });
    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Borrar producto “Leche de casa”' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Borrar “Leche de casa”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar producto' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(USER_PRODUCT_MILK.name)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteCalls).toBe(1);
  });
});
