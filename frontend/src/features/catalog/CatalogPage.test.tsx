import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../../i18n';
import { expectNoAccessibilityViolations } from '../../test/a11y';
import {
  BASE_PRODUCT_BREAD,
  BASE_PRODUCT_MILK,
  CATEGORY_BAKERY,
  CATEGORY_DAIRY,
  baseProductPageResponse,
  categoryPageResponse,
  makeBaseProduct,
} from '../../test/fixtures/catalog';
import {
  internalErrorProblem,
  json,
  networkError,
  problem,
  rateLimitProblem,
  serviceUnavailableProblem,
} from '../../test/fixtures/http';
import { listPageResponse } from '../../test/fixtures/lists';
import { sessionOk, stubFetch } from '../../test/fixtures/session';
import { renderWithProviders } from '../../test/renderWithProviders';

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;

function catalogFetch(handler: Handler) {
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

function productRequests(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls
    .filter((call) => new URL(String(call[0])).pathname === '/base-products')
    .map((call) => ({
      url: new URL(String(call[0])),
      init: (call[1] ?? {}) as RequestInit,
    }));
}

function header(init: RequestInit, name: string): string | null {
  return new Headers(init.headers).get(name);
}

afterEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  await changeLanguage('es');
});

describe('CatalogPage', () => {
  it('muestra la carga y pide la primera página de 20 productos sin filtros', async () => {
    let resolveProducts: ((response: Response) => void) | undefined;
    const fetchMock = catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return new Promise<Response>((resolve) => {
          resolveProducts = resolve;
        });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(await screen.findByRole('heading', { name: 'Catálogo base' })).toBeInTheDocument();
    expect(await screen.findByText('Cargando el catálogo…')).toBeInTheDocument();
    const requests = await waitFor(() => {
      const found = productRequests(fetchMock);
      expect(found).toHaveLength(1);
      return found;
    });
    expect(requests[0]?.url.searchParams.get('page')).toBe('0');
    expect(requests[0]?.url.searchParams.get('size')).toBe('20');
    expect(requests[0]?.url.searchParams.has('text')).toBe(false);
    expect(requests[0]?.url.searchParams.has('categoryId')).toBe(false);
    expect(header(requests[0]!.init, 'Accept-Language')).toBe('es');

    resolveProducts?.(baseProductPageResponse([BASE_PRODUCT_MILK]));

    expect(await screen.findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(screen.queryByText('Cargando el catálogo…')).not.toBeInTheDocument();
  });

  it('abre el formulario de alta relleno desde la acción de crear un producto propio', async () => {
    const user = userEvent.setup();
    const baseProduct = { ...BASE_PRODUCT_MILK, calories: 64 };
    let categoryDetailCalls = 0;
    catalogFetch((url, init) => {
      if (url.pathname === '/base-products' && init.method === 'GET') {
        return baseProductPageResponse([baseProduct]);
      }
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && init.method === 'GET') {
        categoryDetailCalls += 1;
        return json(CATEGORY_DAIRY);
      }
      return undefined;
    });

    const { router } = renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    const action = await screen.findByRole('button', {
      name: 'Crear un producto propio a partir de “Leche entera”',
    });
    expect(action).toBeVisible();

    await user.click(action);

    expect(
      await screen.findByRole('heading', { name: 'Nuevo producto propio' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/productos/mis-productos/nuevo');
    expect(screen.getByLabelText('Nombre')).toHaveValue(baseProduct.name);
    expect(screen.getByLabelText('Descripción')).toHaveValue(baseProduct.description);
    expect(screen.getByLabelText('Unidad por defecto')).toHaveValue('L');
    expect(screen.getByLabelText('Calorías')).toHaveValue('64');
    expect(screen.getByLabelText('Unidad de las calorías')).toHaveValue('ML');
    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();
    expect(categoryDetailCalls).toBe(1);
  });

  it('muestra «No hay resultados» cuando no hay productos', async () => {
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return baseProductPageResponse([]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(await screen.findByText('No hay resultados')).toBeInTheDocument();
  });

  it('muestra el error de carga por código con reintento manual y sin peticiones automáticas', async () => {
    const user = userEvent.setup();
    let calls = 0;
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        calls += 1;
        if (calls === 1) {
          return serviceUnavailableProblem();
        }
        return baseProductPageResponse([BASE_PRODUCT_MILK]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(
      await screen.findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('No se han podido cargar los resultados.')).not.toBeInTheDocument();
    expect(calls).toBe(1);
    const retry = screen.getByRole('button', { name: 'Volver a intentar' });
    expect(retry).not.toHaveFocus();
    await user.click(retry);

    expect(await screen.findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(calls).toBe(2);
    expect(
      screen.queryByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).not.toBeInTheDocument();
  });

  it('muestra el aviso de límite de peticiones al cargar productos', async () => {
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return rateLimitProblem();
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(
      await screen.findByText(
        'Has hecho demasiadas peticiones en poco tiempo. Espera un momento y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('No se han podido cargar los resultados.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Identificador del error:/)).not.toBeInTheDocument();
  });

  it('muestra el aviso de error de red al cargar productos sin correlación', async () => {
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return networkError();
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(
      await screen.findByText(
        'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('No se han podido cargar los resultados.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Identificador del error:/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeInTheDocument();
  });

  it('muestra el error genérico de un 500 con su identificador de correlación', async () => {
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return internalErrorProblem('correlacion-productos');
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(
      await screen.findByText('Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Identificador del error: correlacion-productos')).toBeInTheDocument();
    expect(screen.queryByText('No se han podido cargar los resultados.')).not.toBeInTheDocument();
  });

  it('un 401 al cargar la página siguiente de productos muestra la sesión caducada', async () => {
    const user = userEvent.setup();
    const page0 = Array.from({ length: 20 }, (_, index) => makeBaseProduct(index + 1));
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return baseProductPageResponse(page0, { page: 0, size: 20, totalElements: 30 });
        }
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText('Producto 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
  });

  it('carga la página siguiente, la añade a lo visible y mantiene el foco', async () => {
    const user = userEvent.setup();
    const page0 = Array.from({ length: 20 }, (_, index) => makeBaseProduct(index + 1));
    const page1 = Array.from({ length: 10 }, (_, index) => makeBaseProduct(index + 21));
    let resolveSecondPage: ((response: Response) => void) | undefined;
    const fetchMock = catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return baseProductPageResponse(page0, { page: 0, size: 20, totalElements: 30 });
        }
        if (page === 1) {
          return new Promise<Response>((resolve) => {
            resolveSecondPage = resolve;
          });
        }
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(await screen.findByText('Producto 1')).toBeInTheDocument();
    const loadMore = screen.getByRole('button', { name: 'Cargar más resultados' });
    await user.click(loadMore);

    expect(loadMore).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Cargando…')).toBeInTheDocument();

    resolveSecondPage?.(baseProductPageResponse(page1, { page: 1, size: 20, totalElements: 30 }));

    expect(await screen.findByText('Producto 30')).toBeInTheDocument();
    expect(screen.getByText('Producto 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Producto 30').closest('li')).toHaveFocus();
    });
    const requests = productRequests(fetchMock);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.url.searchParams.get('page')).toBe('1');
    expect(requests[1]?.url.searchParams.get('size')).toBe('20');
  });

  it('mantiene el foco en el botón si después de cargar más resultados quedan páginas', async () => {
    const user = userEvent.setup();
    const page0 = Array.from({ length: 20 }, (_, index) => makeBaseProduct(index + 1));
    const page1 = Array.from({ length: 20 }, (_, index) => makeBaseProduct(index + 21));
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return baseProductPageResponse(page0, { page: 0, size: 20, totalElements: 50 });
        }
        return baseProductPageResponse(page1, { page: 1, size: 20, totalElements: 50 });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText('Producto 1')).toBeInTheDocument();
    const loadMore = screen.getByRole('button', { name: 'Cargar más resultados' });
    await user.click(loadMore);

    expect(await screen.findByText('Producto 40')).toBeInTheDocument();
    const stillMore = screen.getByRole('button', { name: 'Cargar más resultados' });
    expect(stillMore).toHaveFocus();
  });

  it('muestra el error de la página siguiente junto al botón, deja una sola acción y permite reintentar', async () => {
    const user = userEvent.setup();
    const page0 = Array.from({ length: 20 }, (_, index) => makeBaseProduct(index + 1));
    const page1 = Array.from({ length: 10 }, (_, index) => makeBaseProduct(index + 21));
    let pageOneCalls = 0;
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return baseProductPageResponse(page0, { page: 0, size: 20, totalElements: 30 });
        }
        if (page === 1) {
          pageOneCalls += 1;
          if (pageOneCalls === 1) {
            return serviceUnavailableProblem();
          }
          return baseProductPageResponse(page1, { page: 1, size: 20, totalElements: 30 });
        }
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText('Producto 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));

    expect(
      await screen.findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Producto 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    expect(pageOneCalls).toBe(1);
    const retry = screen.getByRole('button', { name: 'Volver a intentar' });
    await waitFor(() => {
      expect(retry).toHaveFocus();
    });

    await user.click(retry);

    expect(await screen.findByText('Producto 21')).toBeInTheDocument();
    expect(pageOneCalls).toBe(2);
    expect(
      screen.queryByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).not.toBeInTheDocument();
  });

  it('envía la búsqueda solo al pulsar Buscar, no vacía, y limpia con su botón', async () => {
    const user = userEvent.setup();
    const fetchMock = catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        const text = url.searchParams.get('text');
        if (text === 'leche') {
          return baseProductPageResponse([BASE_PRODUCT_MILK]);
        }
        return baseProductPageResponse([BASE_PRODUCT_MILK, BASE_PRODUCT_BREAD]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText(BASE_PRODUCT_BREAD.name)).toBeInTheDocument();
    expect(productRequests(fetchMock)).toHaveLength(1);

    const input = screen.getByLabelText('Buscar por nombre');
    await user.type(input, 'leche');

    expect(productRequests(fetchMock)).toHaveLength(1);
    expect(input).toHaveValue('leche');
    const categoryButton = screen.getByRole('button', { name: 'Categoría' });
    expect(categoryButton).toHaveAttribute('aria-disabled', 'true');
    expect(categoryButton).toHaveAccessibleDescription(
      'Borra la búsqueda para filtrar por categoría',
    );

    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => {
      expect(productRequests(fetchMock)).toHaveLength(2);
    });
    expect(screen.queryByText(BASE_PRODUCT_BREAD.name)).not.toBeInTheDocument();
    expect(screen.getByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    const searchRequest = productRequests(fetchMock)[1]!;
    expect(searchRequest.url.searchParams.get('page')).toBe('0');
    expect(searchRequest.url.searchParams.get('text')).toBe('leche');
    expect(searchRequest.url.searchParams.has('categoryId')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));

    expect(input).toHaveValue('');
    expect(await screen.findByText(BASE_PRODUCT_BREAD.name)).toBeInTheDocument();
    await waitFor(() => {
      expect(productRequests(fetchMock)).toHaveLength(3);
    });
    expect(categoryButton).not.toHaveAttribute('aria-disabled');
    const clearRequest = productRequests(fetchMock)[2]!;
    expect(clearRequest.url.searchParams.has('text')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(productRequests(fetchMock)).toHaveLength(3);
  });

  it('filtra por categoría, desactiva la búsqueda con su ayuda y quita el filtro con la opción local', async () => {
    const user = userEvent.setup();
    const fetchMock = catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        const categoryId = url.searchParams.get('categoryId');
        if (categoryId === CATEGORY_DAIRY.id) {
          return baseProductPageResponse([BASE_PRODUCT_MILK]);
        }
        return baseProductPageResponse([BASE_PRODUCT_MILK, BASE_PRODUCT_BREAD]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText(BASE_PRODUCT_BREAD.name)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Lácteos' }));

    await waitFor(() => {
      expect(screen.queryByText(BASE_PRODUCT_BREAD.name)).not.toBeInTheDocument();
    });
    expect(screen.getByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    const filterRequest = productRequests(fetchMock)[1]!;
    expect(filterRequest.url.searchParams.get('categoryId')).toBe(CATEGORY_DAIRY.id);
    expect(filterRequest.url.searchParams.get('page')).toBe('0');
    expect(filterRequest.url.searchParams.has('text')).toBe(false);

    const input = screen.getByLabelText('Buscar por nombre');
    expect(input).toHaveAttribute('aria-disabled', 'true');
    expect(input).toHaveAccessibleDescription('Quita la categoría para buscar por nombre');
    await user.type(input, 'intento');
    expect(input).toHaveValue('');
    expect(productRequests(fetchMock)).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Categoría: Lácteos' }));
    const reopened = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(reopened).findByRole('radio', { name: 'Todas las categorías' }));

    expect(await screen.findByText(BASE_PRODUCT_BREAD.name)).toBeInTheDocument();
    expect(input).not.toHaveAttribute('aria-disabled');
    const clearRequest = productRequests(fetchMock)[2]!;
    expect(clearRequest.url.searchParams.has('categoryId')).toBe(false);
    expect(clearRequest.url.searchParams.has('text')).toBe(false);
  });

  it('actualiza el nombre de la categoría seleccionada al cambiar de idioma', async () => {
    const user = userEvent.setup();
    catalogFetch((url, init) => {
      if (url.pathname === '/base-products') {
        return baseProductPageResponse([BASE_PRODUCT_MILK]);
      }
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && init.method === 'GET') {
        const language = new Headers(init.headers).get('Accept-Language');
        return json({ ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Lácteos' }));
    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();

    await changeLanguage('en');

    expect(await screen.findByRole('button', { name: 'Category: Dairy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Category: Lácteos' })).not.toBeInTheDocument();
  });

  it('reinicia a la primera página al cambiar la búsqueda, cancela la petición y descarta respuestas obsoletas', async () => {
    const user = userEvent.setup();
    const page0 = Array.from({ length: 20 }, (_, index) => makeBaseProduct(index + 1));
    let resolveStalePage: ((response: Response) => void) | undefined;
    let staleSignal: AbortSignal | undefined;
    const fetchMock = catalogFetch((url, init) => {
      if (url.pathname === '/base-products') {
        const text = url.searchParams.get('text');
        if (text === 'leche') {
          return baseProductPageResponse([{ ...BASE_PRODUCT_MILK, name: 'Leche filtrada' }]);
        }
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return baseProductPageResponse(page0, { page: 0, size: 20, totalElements: 30 });
        }
        if (page === 1) {
          staleSignal = init.signal ?? undefined;
          return new Promise<Response>((resolve) => {
            resolveStalePage = resolve;
          });
        }
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText('Producto 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));
    await waitFor(() => {
      expect(staleSignal).toBeDefined();
    });
    expect(staleSignal?.aborted).toBe(false);

    await user.type(screen.getByLabelText('Buscar por nombre'), 'leche');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(await screen.findByText('Leche filtrada')).toBeInTheDocument();
    expect(staleSignal?.aborted).toBe(true);
    const searchRequest = productRequests(fetchMock).find(
      (request) => request.url.searchParams.get('text') === 'leche',
    );
    expect(searchRequest?.url.searchParams.get('page')).toBe('0');
    expect(screen.queryByText('Producto 1')).not.toBeInTheDocument();

    resolveStalePage?.(
      baseProductPageResponse([makeBaseProduct(99)], {
        page: 1,
        size: 20,
        totalElements: 30,
      }),
    );
    await waitFor(() => {
      expect(screen.queryByText('Producto 99')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Leche filtrada')).toBeInTheDocument();
  });

  it('muestra el error de categorías por código junto al selector con reintento manual', async () => {
    const user = userEvent.setup();
    let categoryCalls = 0;
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return baseProductPageResponse([BASE_PRODUCT_MILK, BASE_PRODUCT_BREAD]);
      }
      if (url.pathname === '/categories') {
        categoryCalls += 1;
        if (categoryCalls === 1) {
          return serviceUnavailableProblem();
        }
        return categoryPageResponse([CATEGORY_DAIRY, CATEGORY_BAKERY]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });

    expect(
      await within(dialog).findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByText('No se han podido cargar más categorías.'),
    ).not.toBeInTheDocument();
    expect(categoryCalls).toBe(1);
    expect(screen.getByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Volver a intentar' }));
    expect(await within(dialog).findByRole('radio', { name: 'Lácteos' })).toBeInTheDocument();
    expect(categoryCalls).toBe(2);
  });

  it('un 401 al cargar productos muestra la sesión caducada', async () => {
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Cargando el catálogo…')).not.toBeInTheDocument();
  });

  it('un 401 al cargar categorías muestra la sesión caducada', async () => {
    const user = userEvent.setup();
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return baseProductPageResponse([BASE_PRODUCT_MILK]);
      }
      if (url.pathname === '/categories') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
  });

  it('vuelve a pedir el catálogo en el nuevo idioma al cambiar la interfaz', async () => {
    const fetchMock = catalogFetch((url, init) => {
      if (url.pathname === '/base-products') {
        const language = header(init, 'Accept-Language');
        const product =
          language === 'en' ? { ...BASE_PRODUCT_MILK, name: 'Whole milk' } : BASE_PRODUCT_MILK;
        return baseProductPageResponse([product]);
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText('Leche entera')).toBeInTheDocument();

    await changeLanguage('en');

    expect(await screen.findByText('Whole milk')).toBeInTheDocument();
    expect(screen.queryByText('Leche entera')).not.toBeInTheDocument();
    const requests = productRequests(fetchMock);
    expect(requests).toHaveLength(2);
    expect(header(requests[1]!.init, 'Accept-Language')).toBe('en');
  });

  it('muestra los textos y los avisos de error en otro idioma sin texto del servidor', async () => {
    await changeLanguage('en');
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return problem({
          status: 429,
          code: 'RATE_LIMIT_EXCEEDED',
          detail: 'server detail that must be hidden',
        });
      }
      return undefined;
    });

    renderWithProviders({ initialEntries: ['/productos/catalogo'] });

    expect(await screen.findByRole('heading', { name: 'Base catalog' })).toBeInTheDocument();
    expect(
      await screen.findByText(
        'You have made too many requests in a short time. Wait a moment and try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('server detail that must be hidden')).not.toBeInTheDocument();
    expect(screen.queryByText(/Error ID:/)).not.toBeInTheDocument();
  });

  it('anuncia resultados en una región aria-live y es accesible', async () => {
    const user = userEvent.setup();
    catalogFetch((url) => {
      if (url.pathname === '/base-products') {
        return baseProductPageResponse([BASE_PRODUCT_MILK, BASE_PRODUCT_BREAD]);
      }
      return undefined;
    });

    const { container } = renderWithProviders({ initialEntries: ['/productos/catalogo'] });
    expect(await screen.findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();

    const list = screen.getByRole('list');
    expect(list).toHaveAttribute('aria-live', 'polite');
    await expectNoAccessibilityViolations(container);

    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    await screen.findByRole('dialog', { name: 'Categoría' });
    await expectNoAccessibilityViolations(container);
  });
});
