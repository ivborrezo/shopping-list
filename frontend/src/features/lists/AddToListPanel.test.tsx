import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../../i18n';
import { AppProviders } from '../../app/App';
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
import { json, problem } from '../../test/fixtures/http';
import { LIST_1, LIST_ITEM_MILK } from '../../test/fixtures/lists';
import { sessionOk, stubFetch } from '../../test/fixtures/session';
import { USER_PRODUCT_MILK, userProductPageResponse } from '../../test/fixtures/userProducts';
import * as catalogApi from '../../api/catalog';
import { AddToListPanel } from './AddToListPanel';

vi.mock('../../api/catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/catalog')>();
  return {
    ...actual,
    getBaseProducts: vi.fn((...args: Parameters<typeof actual.getBaseProducts>) =>
      actual.getBaseProducts(...args),
    ),
    getCategories: vi.fn((...args: Parameters<typeof actual.getCategories>) =>
      actual.getCategories(...args),
    ),
  };
});

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;

function panelFetch(handler: Handler) {
  return stubFetch((rawUrl, init) => {
    const url = new URL(rawUrl);
    const requestInit = init ?? {};
    const method = requestInit.method ?? 'GET';
    if (url.pathname === '/session' && method === 'GET') {
      return sessionOk();
    }
    const handled = handler(url, requestInit);
    if (handled !== undefined) {
      return handled;
    }
    if (url.pathname === '/base-products' && method === 'GET') {
      return baseProductPageResponse([BASE_PRODUCT_MILK, BASE_PRODUCT_BREAD]);
    }
    if (url.pathname === '/user-products' && method === 'GET') {
      return userProductPageResponse([USER_PRODUCT_MILK]);
    }
    if (url.pathname === '/categories' && method === 'GET') {
      return categoryPageResponse([CATEGORY_DAIRY, CATEGORY_BAKERY]);
    }
    return new Response(null, { status: 404 });
  });
}

function requests(fetchMock: ReturnType<typeof vi.fn>, method: string, path: string) {
  return fetchMock.mock.calls
    .map((call) => ({
      url: new URL(String(call[0])),
      init: (call[1] ?? {}) as RequestInit,
    }))
    .filter(
      (request) => request.url.pathname === path && (request.init.method ?? 'GET') === method,
    );
}

function requestBody(request: { init: RequestInit }): unknown {
  return typeof request.init.body === 'string' ? JSON.parse(request.init.body) : null;
}

function renderPanel(onItemAdded = vi.fn(), onListNotFound?: () => void) {
  const result = render(
    <AppProviders>
      <AddToListPanel
        listId={LIST_1.id}
        onItemAdded={onItemAdded}
        onListNotFound={onListNotFound}
      />
    </AppProviders>,
  );
  return { ...result, onItemAdded };
}

async function openPanel(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Añadir productos' }));
  return screen.findByRole('dialog', { name: 'Añadir productos' });
}

afterEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  await changeLanguage('es');
});

describe('AddToListPanel', () => {
  it('abre el diálogo con foco, muestra el catálogo base, cambia a Mis productos y cierra con Escape', async () => {
    const fetchMock = panelFetch(() => undefined);
    const user = userEvent.setup();
    const { container } = renderPanel();

    const dialog = await openPanel(user);

    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    expect(await within(dialog).findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(within(dialog).getByText(BASE_PRODUCT_BREAD.name)).toBeInTheDocument();
    const baseRequests = requests(fetchMock, 'GET', '/base-products');
    expect(baseRequests).toHaveLength(1);
    expect(baseRequests[0]?.url.searchParams.get('page')).toBe('0');
    expect(baseRequests[0]?.url.searchParams.get('size')).toBe('20');
    expect(new Headers(baseRequests[0]?.init.headers).get('Accept-Language')).toBe('es');
    await expectNoAccessibilityViolations(container);

    const ownTab = within(dialog).getByRole('tab', { name: 'Mis productos' });
    await user.click(ownTab);

    expect(await within(dialog).findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(within(dialog).getByRole('tab', { name: 'Mis productos' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(requests(fetchMock, 'GET', '/user-products')).toHaveLength(1);

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Añadir productos' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Añadir productos' })).toHaveFocus();
  });

  it('cambia de vista con las flechas del teclado y filtra por categoría en ambas vistas', async () => {
    const fetchMock = panelFetch(() => undefined);
    const user = userEvent.setup();
    renderPanel();

    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);
    const catalogTab = within(dialog).getByRole('tab', { name: 'Catálogo base' });
    catalogTab.focus();
    await user.keyboard('{ArrowRight}');

    expect(within(dialog).getByRole('tab', { name: 'Mis productos' })).toHaveFocus();
    expect(await within(dialog).findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Categoría' }));
    const categoryDialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(categoryDialog).findByRole('radio', { name: 'Lácteos' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'GET', '/user-products')).toHaveLength(2);
    });
    const ownRequests = requests(fetchMock, 'GET', '/user-products');
    expect(ownRequests[1]?.url.searchParams.get('categoryId')).toBe(CATEGORY_DAIRY.id);

    await user.click(within(dialog).getByRole('tab', { name: 'Catálogo base' }));
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);
    await waitFor(() => {
      expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(2);
    });
    await user.click(within(dialog).getByRole('button', { name: 'Categoría' }));
    const catalogCategoryDialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(catalogCategoryDialog).findByRole('radio', { name: 'Lácteos' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(3);
    });
    const baseRequests = requests(fetchMock, 'GET', '/base-products');
    expect(baseRequests[2]?.url.searchParams.get('categoryId')).toBe(CATEGORY_DAIRY.id);
    expect(baseRequests[2]?.url.searchParams.get('page')).toBe('0');
  });

  it('envía la búsqueda solo al pulsar Buscar, no vacía, y la mantiene excluyente con la categoría', async () => {
    const fetchMock = panelFetch(() => undefined);
    const user = userEvent.setup();
    renderPanel();

    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_BREAD.name);
    expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(1);

    const input = within(dialog).getByLabelText('Buscar por nombre');
    await user.type(input, 'Leche');

    expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(1);
    const categoryButton = within(dialog).getByRole('button', { name: 'Categoría' });
    expect(categoryButton).toHaveAttribute('aria-disabled', 'true');
    expect(categoryButton).toHaveAccessibleDescription(
      'Borra la búsqueda para filtrar por categoría',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(2);
    });
    const searchRequest = requests(fetchMock, 'GET', '/base-products')[1]!;
    expect(searchRequest.url.searchParams.get('text')).toBe('Leche');
    expect(searchRequest.url.searchParams.has('categoryId')).toBe(false);

    await user.click(within(dialog).getByRole('button', { name: 'Limpiar búsqueda' }));
    await waitFor(() => {
      expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(3);
    });
    expect(input).toHaveValue('');
    expect(requests(fetchMock, 'GET', '/base-products')[2]?.url.searchParams.has('text')).toBe(
      false,
    );

    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(3);
  });

  it('muestra «No hay resultados» cuando la búsqueda o el filtro no devuelven productos', async () => {
    panelFetch((url, init) => {
      if (url.pathname === '/base-products' && init.method === 'GET') {
        return baseProductPageResponse([]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderPanel();

    const dialog = await openPanel(user);
    expect(await within(dialog).findByText('No hay resultados')).toBeInTheDocument();
  });

  it('muestra filter.loadError cuando la carga de resultados falla con un error no tipado', async () => {
    panelFetch(() => undefined);
    vi.mocked(catalogApi.getBaseProducts).mockRejectedValueOnce(new Error('fallo inesperado'));
    const user = userEvent.setup();
    renderPanel();

    const dialog = await openPanel(user);

    expect(
      await within(dialog).findByText('No se han podido cargar los resultados.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/Identificador del error:/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Volver a intentar' })).toBeInTheDocument();
  });

  it('muestra filter.categoryError cuando la carga de categorías falla con un error no tipado', async () => {
    panelFetch(() => undefined);
    vi.mocked(catalogApi.getCategories).mockRejectedValueOnce(new Error('fallo inesperado'));
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);
    await user.click(within(dialog).getByRole('button', { name: 'Categoría' }));
    const categoryDialog = await screen.findByRole('dialog', { name: 'Categoría' });

    expect(
      await within(categoryDialog).findByText('No se han podido cargar más categorías.'),
    ).toBeInTheDocument();
    expect(within(categoryDialog).queryByText(/Identificador del error:/)).not.toBeInTheDocument();
    expect(
      within(categoryDialog).getByRole('button', { name: 'Volver a intentar' }),
    ).toBeInTheDocument();
  });

  it('muestra el error de carga con reintento manual y sin peticiones automáticas', async () => {
    let baseCalls = 0;
    const fetchMock = panelFetch((url, init) => {
      if (url.pathname === '/base-products' && init.method === 'GET') {
        baseCalls += 1;
        if (baseCalls === 1) {
          return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
        }
        return baseProductPageResponse([BASE_PRODUCT_MILK]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderPanel();

    const dialog = await openPanel(user);
    expect(
      await within(dialog).findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(baseCalls).toBe(1);

    await user.click(within(dialog).getByRole('button', { name: 'Volver a intentar' }));
    expect(await within(dialog).findByText(BASE_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(baseCalls).toBe(2);
    expect(requests(fetchMock, 'GET', '/base-products')).toHaveLength(2);
  });

  it('muestra el error de categorías por código junto al selector con reintento', async () => {
    let categoryCalls = 0;
    panelFetch((url, init) => {
      if (url.pathname === '/categories' && init.method === 'GET') {
        categoryCalls += 1;
        if (categoryCalls === 1) {
          return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
        }
        return categoryPageResponse([CATEGORY_DAIRY, CATEGORY_BAKERY]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);
    await user.click(within(dialog).getByRole('button', { name: 'Categoría' }));
    const categoryDialog = await screen.findByRole('dialog', { name: 'Categoría' });

    expect(
      await within(categoryDialog).findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(categoryCalls).toBe(1);

    await user.click(within(categoryDialog).getByRole('button', { name: 'Volver a intentar' }));
    expect(
      await within(categoryDialog).findByRole('radio', { name: 'Lácteos' }),
    ).toBeInTheDocument();
    expect(categoryCalls).toBe(2);
  });

  it('carga la página siguiente de resultados, conserva lo visible y mantiene el foco', async () => {
    const page0 = Array.from({ length: 20 }, (_, index) => makeBaseProduct(index + 1));
    const page1 = Array.from({ length: 10 }, (_, index) => makeBaseProduct(index + 21));
    const fetchMock = panelFetch((url, init) => {
      if (url.pathname === '/base-products' && init.method === 'GET') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return baseProductPageResponse(page0, { page: 0, size: 20, totalElements: 30 });
        }
        return baseProductPageResponse(page1, { page: 1, size: 20, totalElements: 30 });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openPanel(user);
    expect(await within(dialog).findByText('Producto 1')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cargar más resultados' }));

    expect(await within(dialog).findByText('Producto 30')).toBeInTheDocument();
    expect(within(dialog).getByText('Producto 1')).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Cargar más resultados' }),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByText('Producto 30').closest('li')).toHaveFocus();
    });
    const baseRequests = requests(fetchMock, 'GET', '/base-products');
    expect(baseRequests).toHaveLength(2);
    expect(baseRequests[1]?.url.searchParams.get('page')).toBe('1');
  });

  it('añade un producto base con su tipo y el idioma de la interfaz y mantiene el panel abierto', async () => {
    await changeLanguage('eu');
    const addedItem = { ...LIST_ITEM_MILK, displayName: 'Esne osoa' };
    const fetchMock = panelFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
        return json(addedItem, { status: 201 });
      }
      return undefined;
    });
    const onItemAdded = vi.fn();
    const user = userEvent.setup();
    renderPanel(onItemAdded);
    await user.click(screen.getByRole('button', { name: 'Gehitu produktuak' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gehitu produktuak' });
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Gehitu “Leche entera” zerrendara',
      }),
    );

    await waitFor(() => {
      expect(onItemAdded).toHaveBeenCalledWith(addedItem);
    });
    const postRequests = requests(fetchMock, 'POST', `/lists/${LIST_1.id}/items`);
    expect(postRequests).toHaveLength(1);
    expect(requestBody(postRequests[0]!)).toEqual({
      productId: BASE_PRODUCT_MILK.id,
      productType: 'BASE',
    });
    expect(new Headers(postRequests[0]?.init.headers).get('Accept-Language')).toBe('eu');
    expect(screen.getByRole('dialog', { name: 'Gehitu produktuak' })).toBeInTheDocument();
  });

  it('añade un producto propio con productType USER', async () => {
    const addedItem = {
      ...LIST_ITEM_MILK,
      productType: 'USER' as const,
      displayName: USER_PRODUCT_MILK.name,
    };
    const fetchMock = panelFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
        return json(addedItem, { status: 201 });
      }
      return undefined;
    });
    const onItemAdded = vi.fn();
    const user = userEvent.setup();
    renderPanel(onItemAdded);
    const dialog = await openPanel(user);
    await user.click(within(dialog).getByRole('tab', { name: 'Mis productos' }));
    await within(dialog).findByText(USER_PRODUCT_MILK.name);

    await user.click(
      within(dialog).getByRole('button', {
        name: `Añadir “${USER_PRODUCT_MILK.name}” a la lista`,
      }),
    );

    await waitFor(() => {
      expect(onItemAdded).toHaveBeenCalledWith(addedItem);
    });
    const postRequests = requests(fetchMock, 'POST', `/lists/${LIST_1.id}/items`);
    expect(postRequests).toHaveLength(1);
    expect(requestBody(postRequests[0]!)).toEqual({
      productId: USER_PRODUCT_MILK.id,
      productType: 'USER',
    });
  });

  it.each([
    [409, 'DUPLICATE_LIST_ITEM', 'Este producto ya está en la lista.'],
    [
      400,
      'INVALID_PRODUCT_REFERENCE',
      'Este producto ya no está disponible, así que no se ha añadido a la lista.',
    ],
    [
      503,
      'PRODUCT_SERVICE_UNAVAILABLE',
      'El catálogo no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
    ],
    [403, 'OWNER_MISMATCH', 'No puedes realizar esta operación porque no tienes permiso.'],
    [403, 'ACCESS_DENIED', 'No puedes realizar esta operación porque no tienes permiso.'],
  ])(
    'muestra el aviso de añadir con %i %s junto al resultado y no cambia la lista',
    async (status, code, message) => {
      let postCalls = 0;
      panelFetch((url, init) => {
        if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
          postCalls += 1;
          return problem({ status, code, detail: 'texto del servidor' });
        }
        return undefined;
      });
      const onItemAdded = vi.fn();
      const user = userEvent.setup();
      renderPanel(onItemAdded);
      const dialog = await openPanel(user);
      await within(dialog).findByText(BASE_PRODUCT_MILK.name);

      await user.click(
        within(dialog).getByRole('button', {
          name: `Añadir “${BASE_PRODUCT_MILK.name}” a la lista`,
        }),
      );

      expect(await within(dialog).findByText(message)).toBeInTheDocument();
      expect(within(dialog).queryByText('texto del servidor')).not.toBeInTheDocument();
      expect(onItemAdded).not.toHaveBeenCalled();
      expect(postCalls).toBe(1);
    },
  );

  it('ignora una segunda pulsación mientras la petición de alta está en vuelo', async () => {
    let resolvePost: ((response: Response) => void) | undefined;
    const fetchMock = panelFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolvePost = resolve;
        });
      }
      return undefined;
    });
    const onItemAdded = vi.fn();
    const user = userEvent.setup();
    renderPanel(onItemAdded);
    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);
    const addButton = within(dialog).getByRole('button', {
      name: `Añadir “${BASE_PRODUCT_MILK.name}” a la lista`,
    });

    const firstClick = user.click(addButton);
    const secondClick = user.click(addButton);
    await Promise.all([firstClick, secondClick]);

    expect(requests(fetchMock, 'POST', `/lists/${LIST_1.id}/items`)).toHaveLength(1);
    expect(addButton).toHaveAttribute('aria-disabled', 'true');

    resolvePost?.(json(LIST_ITEM_MILK, { status: 201 }));

    await waitFor(() => {
      expect(onItemAdded).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(addButton).not.toHaveAttribute('aria-disabled', 'true');
    });
  });

  it('reenvía el alta tras terminar la primera petición y muestra el aviso de duplicado', async () => {
    let postCalls = 0;
    let resolveFirstPost: ((response: Response) => void) | undefined;
    const fetchMock = panelFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
        postCalls += 1;
        if (postCalls === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirstPost = resolve;
          });
        }
        return problem({ status: 409, code: 'DUPLICATE_LIST_ITEM' });
      }
      return undefined;
    });
    const onItemAdded = vi.fn();
    const user = userEvent.setup();
    renderPanel(onItemAdded);
    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);
    const addButton = within(dialog).getByRole('button', {
      name: `Añadir “${BASE_PRODUCT_MILK.name}” a la lista`,
    });

    await user.click(addButton);
    expect(requests(fetchMock, 'POST', `/lists/${LIST_1.id}/items`)).toHaveLength(1);

    resolveFirstPost?.(json(LIST_ITEM_MILK, { status: 201 }));

    await waitFor(() => {
      expect(onItemAdded).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(addButton).not.toHaveAttribute('aria-disabled', 'true');
    });

    await user.click(addButton);

    expect(
      await within(dialog).findByText('Este producto ya está en la lista.'),
    ).toBeInTheDocument();
    expect(requests(fetchMock, 'POST', `/lists/${LIST_1.id}/items`)).toHaveLength(2);
    expect(onItemAdded).toHaveBeenCalledTimes(1);
  });

  it('avisa de LIST_NOT_FOUND al añadir y delega la vuelta a Mis listas', async () => {
    panelFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
        return problem({ status: 404, code: 'LIST_NOT_FOUND' });
      }
      return undefined;
    });
    const onItemAdded = vi.fn();
    const onListNotFound = vi.fn();
    const user = userEvent.setup();
    renderPanel(onItemAdded, onListNotFound);
    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);

    await user.click(
      within(dialog).getByRole('button', {
        name: `Añadir “${BASE_PRODUCT_MILK.name}” a la lista`,
      }),
    );

    expect(
      await within(dialog).findByText('No se ha encontrado la lista. Puede que se haya borrado.'),
    ).toBeInTheDocument();
    expect(onListNotFound).toHaveBeenCalledTimes(1);
    expect(onItemAdded).not.toHaveBeenCalled();
  });

  it('actualiza el nombre de la categoría seleccionada en el catálogo del panel al cambiar de idioma', async () => {
    panelFetch((url, init) => {
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && init.method === 'GET') {
        const language = new Headers(init.headers).get('Accept-Language');
        return json({ ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openPanel(user);
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);

    await user.click(within(dialog).getByRole('button', { name: 'Categoría' }));
    const categoryDialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(categoryDialog).findByRole('radio', { name: 'Lácteos' }));
    expect(
      await within(dialog).findByRole('button', { name: 'Categoría: Lácteos' }),
    ).toBeInTheDocument();

    await changeLanguage('en');

    expect(
      await within(dialog).findByRole('button', { name: 'Category: Dairy' }),
    ).toBeInTheDocument();
  });

  it('actualiza el nombre de la categoría seleccionada en Mis productos del panel al cambiar de idioma', async () => {
    panelFetch((url, init) => {
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && init.method === 'GET') {
        const language = new Headers(init.headers).get('Accept-Language');
        return json({ ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openPanel(user);
    await user.click(within(dialog).getByRole('tab', { name: 'Mis productos' }));
    await within(dialog).findByText(USER_PRODUCT_MILK.name);

    await user.click(within(dialog).getByRole('button', { name: 'Categoría' }));
    const categoryDialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(categoryDialog).findByRole('radio', { name: 'Lácteos' }));
    expect(
      await within(dialog).findByRole('button', { name: 'Categoría: Lácteos' }),
    ).toBeInTheDocument();

    await changeLanguage('en');

    expect(
      await within(dialog).findByRole('button', { name: 'Category: Dairy' }),
    ).toBeInTheDocument();
  });

  it('ignora productos inactivos en Mis productos', async () => {
    panelFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([
          USER_PRODUCT_MILK,
          { ...USER_PRODUCT_MILK, id: 'inactivo', name: 'Producto inactivo', isActive: false },
        ]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openPanel(user);
    await user.click(within(dialog).getByRole('tab', { name: 'Mis productos' }));

    expect(await within(dialog).findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(within(dialog).queryByText('Producto inactivo')).not.toBeInTheDocument();
  });
});
