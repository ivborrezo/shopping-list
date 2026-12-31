import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../../i18n';
import { expectNoAccessibilityViolations } from '../../test/a11y';
import {
  BASE_PRODUCT_MILK,
  CATEGORY_BAKERY,
  CATEGORY_DAIRY,
  baseProductPageResponse,
  categoryPageResponse,
} from '../../test/fixtures/catalog';
import { json, problem } from '../../test/fixtures/http';
import { listPageResponse } from '../../test/fixtures/lists';
import { sessionOk, stubFetch } from '../../test/fixtures/session';
import { USER_PRODUCT_MILK, userProductPageResponse } from '../../test/fixtures/userProducts';
import { renderWithProviders } from '../../test/renderWithProviders';
import { stubMatchMedia } from '../../test/matchMedia';

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;

function formFetch(handler: Handler) {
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
    if (url.pathname === '/base-products' && method === 'GET') {
      return baseProductPageResponse([]);
    }
    const handled = handler(url, requestInit);
    if (handled !== undefined) {
      return handled;
    }
    if (url.pathname === '/categories' && method === 'GET') {
      return categoryPageResponse([CATEGORY_DAIRY, CATEGORY_BAKERY]);
    }
    if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && method === 'GET') {
      return json(CATEGORY_DAIRY);
    }
    if (url.pathname === `/categories/${CATEGORY_BAKERY.id}` && method === 'GET') {
      return json(CATEGORY_BAKERY);
    }
    if (url.pathname === '/user-products' && method === 'GET') {
      return userProductPageResponse([]);
    }
    return new Response(null, { status: 404 });
  });
}

function requestMethod(call: unknown[]): string {
  return ((call[1] ?? {}) as RequestInit).method ?? 'GET';
}

function requests(fetchMock: ReturnType<typeof vi.fn>, method: string, path: string) {
  return fetchMock.mock.calls.filter((call) => {
    const url = new URL(String(call[0]));
    return url.pathname === path && requestMethod(call) === method;
  });
}

function requestBody(call: unknown[]): unknown {
  const init = (call[1] ?? {}) as RequestInit;
  return typeof init.body === 'string' ? JSON.parse(init.body) : null;
}

function requestHeader(call: unknown[], name: string): string | null {
  const init = (call[1] ?? {}) as RequestInit;
  return new Headers(init.headers).get(name);
}

function withName(product: typeof USER_PRODUCT_MILK, name: string) {
  return { ...product, name };
}

async function fillRequiredFields(
  user: ReturnType<typeof userEvent.setup>,
  name = 'Producto propio',
) {
  const nameInput = await screen.findByLabelText('Nombre');
  await user.type(nameInput, name);
  await user.selectOptions(await screen.findByLabelText('Unidad por defecto'), 'UNIT');
  await user.selectOptions(await screen.findByLabelText('Unidad de las calorías'), 'UNIT');
}

afterEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  await changeLanguage('es');
});

describe('OwnProductForm', () => {
  it('muestra el alta vacía con las unidades traducidas y valida al salir y al guardar sin peticiones', async () => {
    const user = userEvent.setup();
    const fetchMock = formFetch(() => undefined);
    const { container } = renderWithProviders({
      initialEntries: ['/productos/mis-productos/nuevo'],
    });

    expect(
      await screen.findByRole('heading', { name: 'Nuevo producto propio' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Nuevo producto propio' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('');
    expect(screen.getByLabelText('Descripción')).toHaveValue('');
    expect(screen.getByLabelText('Unidad por defecto')).toHaveValue('');
    expect(screen.getByLabelText('Calorías')).toHaveValue('');
    expect(screen.getByLabelText('Unidad de las calorías')).toHaveValue('');
    const unitSelect = screen.getByLabelText('Unidad por defecto');
    for (const unit of ['kg', 'g', 'l', 'ml', 'unidad', 'docena']) {
      expect(within(unitSelect).getByRole('option', { name: unit })).toBeInTheDocument();
    }
    const caloriesPerSelect = screen.getByLabelText('Unidad de las calorías');
    for (const unit of ['g', 'ml', 'unidad']) {
      expect(within(caloriesPerSelect).getByRole('option', { name: unit })).toBeInTheDocument();
    }

    const nameInput = screen.getByLabelText('Nombre');
    await user.click(nameInput);
    await user.tab();
    expect(await screen.findByText('Escribe un nombre.')).toBeInTheDocument();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');

    const defaultUnit = screen.getByLabelText('Unidad por defecto');
    await user.click(defaultUnit);
    await user.tab();
    expect(await screen.findByText('Elige la unidad por defecto.')).toBeInTheDocument();

    const caloriesPer = screen.getByLabelText('Unidad de las calorías');
    await user.click(caloriesPer);
    await user.tab();
    expect(await screen.findByText('Elige la unidad de las calorías.')).toBeInTheDocument();

    const calories = screen.getByLabelText('Calorías');
    await user.type(calories, '1.5');
    await user.tab();
    expect(await screen.findByText('Las calorías deben ser un número entero.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(screen.getByText('Escribe un nombre.')).toBeInTheDocument();
    expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(0);
    expect(requests(fetchMock, 'GET', '/user-products')).toHaveLength(0);
    await expectNoAccessibilityViolations(container);
  });

  it('valida la longitud máxima del nombre al escribir sin enviar peticiones', async () => {
    const user = userEvent.setup();
    const fetchMock = formFetch(() => undefined);
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });

    const nameInput = await screen.findByLabelText('Nombre');
    await user.type(nameInput, 'a'.repeat(129));

    expect(
      await screen.findByText('El nombre no puede superar los 128 caracteres.'),
    ).toBeInTheDocument();
    expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(0);
  });

  it('guarda un alta vacía con los datos rellenados y vuelve a Mis productos con el aviso y el enlace', async () => {
    const user = userEvent.setup();
    const created = withName(USER_PRODUCT_MILK, 'Leche casera');
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === '/user-products' && method === 'POST') {
        return json(created);
      }
      if (url.pathname === '/user-products' && method === 'GET') {
        return userProductPageResponse([created]);
      }
      return undefined;
    });
    const { router } = renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });

    expect(
      await screen.findByRole('heading', { name: 'Nuevo producto propio' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nombre'), created.name);
    await user.type(screen.getByLabelText('Descripción'), 'Leche de la tienda');
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Lácteos' }));
    await user.selectOptions(screen.getByLabelText('Unidad por defecto'), 'L');
    await user.type(screen.getByLabelText('Calorías'), '64');
    await user.selectOptions(screen.getByLabelText('Unidad de las calorías'), 'ML');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(1);
    });
    const body = requestBody(requests(fetchMock, 'POST', '/user-products')[0]!);
    expect(body).toEqual({
      name: created.name,
      description: 'Leche de la tienda',
      categoryId: CATEGORY_DAIRY.id,
      defaultUnit: 'L',
      calories: 64,
      caloriesPer: 'ML',
    });
    expect(router.state.location.pathname).toBe('/productos/mis-productos');
    expect(await screen.findByText('Producto propio “Leche casera” creado.')).toBeInTheDocument();
    const notice = screen
      .getByText('Producto propio “Leche casera” creado.')
      .closest('[role="status"]');
    expect(notice).not.toBeNull();
    expect(
      within(notice as HTMLElement).getByRole('link', { name: 'Ver producto' }),
    ).toHaveAttribute('href', `/productos/mis-productos/${created.id}`);
    expect(
      screen.queryByRole('dialog', { name: '¿Descartar los cambios?' }),
    ).not.toBeInTheDocument();
    const listRequest = requests(fetchMock, 'GET', '/user-products')[0];
    expect(listRequest).toBeDefined();
    expect(new URL(String(listRequest?.[0])).searchParams.get('page')).toBe('0');
  });

  it('en el alta desde un producto base muestra la categoría por identificador y envía todos los valores visibles con basedOnBaseId', async () => {
    const user = userEvent.setup();
    let categoryDetailCalls = 0;
    const created = withName(USER_PRODUCT_MILK, BASE_PRODUCT_MILK.name);
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && method === 'GET') {
        categoryDetailCalls += 1;
        return json(CATEGORY_DAIRY);
      }
      if (url.pathname === '/user-products' && method === 'POST') {
        return json(created);
      }
      return undefined;
    });
    const { router } = renderWithProviders({
      initialEntries: [
        {
          pathname: '/productos/mis-productos/nuevo',
          state: { baseProduct: BASE_PRODUCT_MILK, from: '/productos/catalogo' },
        },
      ],
    });

    expect(
      await screen.findByRole('heading', { name: 'Nuevo producto propio' }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText('Nombre')).toHaveValue(BASE_PRODUCT_MILK.name);
    expect(screen.getByLabelText('Descripción')).toHaveValue(BASE_PRODUCT_MILK.description);
    expect(screen.getByLabelText('Unidad por defecto')).toHaveValue('L');
    expect(screen.getByLabelText('Unidad de las calorías')).toHaveValue('ML');
    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();
    expect(categoryDetailCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(1);
    });
    expect(requestBody(requests(fetchMock, 'POST', '/user-products')[0]!)).toEqual({
      basedOnBaseId: BASE_PRODUCT_MILK.id,
      name: BASE_PRODUCT_MILK.name,
      description: BASE_PRODUCT_MILK.description,
      categoryId: CATEGORY_DAIRY.id,
      defaultUnit: 'L',
      calories: null,
      caloriesPer: 'ML',
    });
    expect(router.state.location.pathname).toBe('/productos/mis-productos');
  });

  it('en el alta desde un producto base envía todos los valores del formulario con los cambios y basedOnBaseId', async () => {
    const user = userEvent.setup();
    const created = withName(USER_PRODUCT_MILK, 'Leche desnatada');
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === '/user-products' && method === 'POST') {
        return json(created);
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [
        {
          pathname: '/productos/mis-productos/nuevo',
          state: { baseProduct: BASE_PRODUCT_MILK, from: '/productos/catalogo' },
        },
      ],
    });

    const nameInput = await screen.findByLabelText('Nombre');
    await user.clear(nameInput);
    await user.type(nameInput, 'Leche desnatada');
    await user.click(await screen.findByRole('button', { name: 'Categoría: Lácteos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Panadería' }));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(1);
    });
    expect(requestBody(requests(fetchMock, 'POST', '/user-products')[0]!)).toEqual({
      basedOnBaseId: BASE_PRODUCT_MILK.id,
      name: 'Leche desnatada',
      description: BASE_PRODUCT_MILK.description,
      categoryId: CATEGORY_BAKERY.id,
      defaultUnit: 'L',
      calories: null,
      caloriesPer: 'ML',
    });
  });

  it('en el alta desde un producto base envía los valores visibles aunque cambie el idioma antes de guardar', async () => {
    const user = userEvent.setup();
    const created = withName(USER_PRODUCT_MILK, BASE_PRODUCT_MILK.name);
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && method === 'GET') {
        const language = new Headers(init.headers).get('Accept-Language');
        return json({ ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' });
      }
      if (url.pathname === '/user-products' && method === 'POST') {
        return json(created);
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [
        {
          pathname: '/productos/mis-productos/nuevo',
          state: { baseProduct: BASE_PRODUCT_MILK, from: '/productos/catalogo' },
        },
      ],
    });

    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();
    await changeLanguage('en');
    expect(await screen.findByRole('button', { name: 'Category: Dairy' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue(BASE_PRODUCT_MILK.name);
    expect(screen.getByLabelText('Description')).toHaveValue(BASE_PRODUCT_MILK.description);

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(1);
    });
    expect(requestBody(requests(fetchMock, 'POST', '/user-products')[0]!)).toEqual({
      basedOnBaseId: BASE_PRODUCT_MILK.id,
      name: BASE_PRODUCT_MILK.name,
      description: BASE_PRODUCT_MILK.description,
      categoryId: CATEGORY_DAIRY.id,
      defaultUnit: 'L',
      calories: null,
      caloriesPer: 'ML',
    });
  });

  it('en el alta desde producto base con producto base no válido muestra el aviso y el siguiente guardado ya no depende del base', async () => {
    const user = userEvent.setup();
    let postCalls = 0;
    const created = withName(USER_PRODUCT_MILK, BASE_PRODUCT_MILK.name);
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === '/user-products' && method === 'POST') {
        postCalls += 1;
        if (postCalls === 1) {
          return problem({ status: 400, code: 'INVALID_BASE_PRODUCT' });
        }
        return json(created);
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [
        {
          pathname: '/productos/mis-productos/nuevo',
          state: { baseProduct: BASE_PRODUCT_MILK, from: '/productos/catalogo' },
        },
      ],
    });

    await screen.findByRole('button', { name: 'Categoría: Lácteos' });
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText(
        'El producto base del que procede ya no es válido, así que el producto no se ha creado.',
      ),
    ).toBeInTheDocument();
    expect(postCalls).toBe(1);
    expect(screen.getByLabelText('Nombre')).toHaveValue(BASE_PRODUCT_MILK.name);
    expect(screen.getByRole('heading', { name: 'Nuevo producto propio' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(postCalls).toBe(2);
    });
    const secondBody = requestBody(requests(fetchMock, 'POST', '/user-products')[1]!);
    expect(secondBody).toEqual({
      name: BASE_PRODUCT_MILK.name,
      description: BASE_PRODUCT_MILK.description,
      categoryId: CATEGORY_DAIRY.id,
      defaultUnit: 'L',
      calories: null,
      caloriesPer: 'ML',
    });
  });

  it('muestra la carga de la edición, el error con reintento y el formulario relleno', async () => {
    const user = userEvent.setup();
    let productCalls = 0;
    let resolveFirstLoad: ((response: Response) => void) | undefined;
    formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        productCalls += 1;
        if (productCalls === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirstLoad = resolve;
          });
        }
        return json(USER_PRODUCT_MILK);
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(
      await screen.findByRole('heading', { name: 'Editar producto propio' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    await waitFor(() => {
      expect(productCalls).toBe(1);
      expect(resolveFirstLoad).toBeDefined();
    });
    resolveFirstLoad?.(problem({ status: 503, code: 'SERVICE_UNAVAILABLE' }));
    expect(
      await screen.findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(productCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByLabelText('Nombre')).toHaveValue(USER_PRODUCT_MILK.name);
    expect(screen.getByLabelText('Descripción')).toHaveValue(USER_PRODUCT_MILK.description);
    expect(screen.getByLabelText('Unidad por defecto')).toHaveValue('L');
    expect(screen.getByLabelText('Calorías')).toHaveValue('64');
    expect(screen.getByLabelText('Unidad de las calorías')).toHaveValue('ML');
    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();
    expect(productCalls).toBe(2);
  });

  it('permite cancelar mientras carga la edición y vuelve a Mis productos sin peticiones', async () => {
    const user = userEvent.setup();
    const fetchMock = formFetch((url, init) => {
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'GET') {
        return new Promise<Response>(() => {});
      }
      return undefined;
    });
    const { router } = renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(
      await screen.findByRole('heading', { name: 'Editar producto propio' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/productos/mis-productos');
    });
    expect(requests(fetchMock, 'GET', '/user-products')).toHaveLength(1);
  });

  it('edita un producto, envía null en los campos vaciados, omite los no tocados y actualiza la fila sin pedir el listado', async () => {
    const user = userEvent.setup();
    const updated = {
      ...USER_PRODUCT_MILK,
      name: 'Leche nueva',
      description: null,
      categoryId: null,
      calories: null,
    };
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === '/user-products' && method === 'GET') {
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        return json(USER_PRODUCT_MILK);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'PATCH') {
        return json(updated);
      }
      return undefined;
    });
    const { router } = renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar “Leche de casa”' }));

    expect(
      await screen.findByRole('heading', { name: 'Editar producto propio' }),
    ).toBeInTheDocument();
    const nameInput = await screen.findByLabelText('Nombre');
    expect(nameInput).toHaveValue(USER_PRODUCT_MILK.name);
    await user.clear(nameInput);
    await user.type(nameInput, 'Leche nueva');
    await user.clear(screen.getByLabelText('Descripción'));
    await user.clear(screen.getByLabelText('Calorías'));
    await user.click(await screen.findByRole('button', { name: 'Categoría: Lácteos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Sin categoría' }));

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)).toHaveLength(
        1,
      );
    });
    expect(
      requestBody(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)[0]!),
    ).toEqual({
      name: 'Leche nueva',
      description: null,
      categoryId: null,
      calories: null,
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/productos/mis-productos');
    });
    expect(await screen.findByText(updated.name)).toBeInTheDocument();
    expect(screen.queryByText(USER_PRODUCT_MILK.name)).not.toBeInTheDocument();
    expect(requests(fetchMock, 'GET', '/user-products')).toHaveLength(1);
    expect(
      screen.queryByRole('dialog', { name: '¿Descartar los cambios?' }),
    ).not.toBeInTheDocument();
  });

  it('en la edición sin cambios envía un cuerpo vacío', async () => {
    const user = userEvent.setup();
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        return json(USER_PRODUCT_MILK);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'PATCH') {
        return json(USER_PRODUCT_MILK);
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(await screen.findByLabelText('Nombre')).toHaveValue(USER_PRODUCT_MILK.name);
    await screen.findByRole('button', { name: 'Categoría: Lácteos' });
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)).toHaveLength(
        1,
      );
    });
    expect(
      requestBody(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)[0]!),
    ).toEqual({});
  });

  it('actualiza el nombre de la categoría inicial al cambiar de idioma sin volver a pedir el producto', async () => {
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        return json(USER_PRODUCT_MILK);
      }
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && method === 'GET') {
        const language = new Headers(init.headers).get('Accept-Language');
        return json({ ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' });
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();
    await changeLanguage('en');

    expect(await screen.findByRole('button', { name: 'Category: Dairy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Category: Lácteos' })).not.toBeInTheDocument();
    const categoryCalls = requests(fetchMock, 'GET', `/categories/${CATEGORY_DAIRY.id}`);
    expect(categoryCalls).toHaveLength(2);
    expect(requestHeader(categoryCalls[1]!, 'Accept-Language')).toBe('en');
    expect(requests(fetchMock, 'GET', `/user-products/${USER_PRODUCT_MILK.id}`)).toHaveLength(1);
  });

  it('actualiza el nombre de la categoría elegida manualmente al cambiar de idioma', async () => {
    const user = userEvent.setup();
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && method === 'GET') {
        const language = new Headers(init.headers).get('Accept-Language');
        return json({ ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' });
      }
      return undefined;
    });
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });

    await user.click(await screen.findByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Lácteos' }));
    expect(await screen.findByRole('button', { name: 'Categoría: Lácteos' })).toBeInTheDocument();

    await changeLanguage('en');

    expect(await screen.findByRole('button', { name: 'Category: Dairy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Category: Lácteos' })).not.toBeInTheDocument();
    const detailCalls = requests(fetchMock, 'GET', `/categories/${CATEGORY_DAIRY.id}`);
    expect(detailCalls).toHaveLength(1);
    expect(requestHeader(detailCalls[0]!, 'Accept-Language')).toBe('en');
  });

  it('muestra productForm.categoryUnavailable si la categoría cargada no existe y no deja guardar con ella', async () => {
    const user = userEvent.setup();
    const updated = { ...USER_PRODUCT_MILK, categoryId: null };
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        return json(USER_PRODUCT_MILK);
      }
      if (url.pathname === `/categories/${CATEGORY_DAIRY.id}` && method === 'GET') {
        return problem({ status: 404, code: 'CATEGORY_NOT_FOUND' });
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'PATCH') {
        return json(updated);
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(
      await screen.findByText(
        'La categoría del producto ya no existe. Elige otra o deja el producto sin categoría.',
      ),
    ).toBeInTheDocument();
    await screen.findByLabelText('Nombre');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('La categoría elegida ya no existe. Elige otra.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        'La categoría del producto ya no existe. Elige otra o deja el producto sin categoría.',
      ),
    ).not.toBeInTheDocument();
    expect(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Sin categoría' }));
    expect(
      screen.queryByText(
        'La categoría del producto ya no existe. Elige otra o deja el producto sin categoría.',
      ),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)).toHaveLength(
        1,
      );
    });
    expect(
      requestBody(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)[0]!),
    ).toEqual({ categoryId: null });
  });

  it('muestra productForm.categoryUnavailable si CATEGORY_NOT_FOUND se recibe al guardar', async () => {
    const user = userEvent.setup();
    let patchCalls = 0;
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        return json(USER_PRODUCT_MILK);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'PATCH') {
        patchCalls += 1;
        if (patchCalls === 1) {
          return problem({ status: 404, code: 'CATEGORY_NOT_FOUND' });
        }
        return json(USER_PRODUCT_MILK);
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    await screen.findByLabelText('Nombre');
    await screen.findByRole('button', { name: 'Categoría: Lácteos' });
    await user.clear(screen.getByLabelText('Nombre'));
    await user.type(screen.getByLabelText('Nombre'), 'Otro nombre');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText(
        'La categoría del producto ya no existe. Elige otra o deja el producto sin categoría.',
      ),
    ).toBeInTheDocument();
    expect(patchCalls).toBe(1);
    expect(screen.getByRole('heading', { name: 'Editar producto propio' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('La categoría elegida ya no existe. Elige otra.'),
    ).toBeInTheDocument();
    expect(patchCalls).toBe(1);
    expect(requests(fetchMock, 'PATCH', `/user-products/${USER_PRODUCT_MILK.id}`)).toHaveLength(1);
  });

  it('asocia los errores por campo de VALIDATION_FAILED a su campo y muestra error.validation si no se pueden asociar', async () => {
    const user = userEvent.setup();
    let postCalls = 0;
    formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === '/user-products' && method === 'POST') {
        postCalls += 1;
        if (postCalls === 1) {
          return problem({
            status: 400,
            code: 'VALIDATION_FAILED',
            errors: [{ field: 'name', code: 'Size', message: 'size' }],
          });
        }
        if (postCalls === 2) {
          return problem({
            status: 400,
            code: 'VALIDATION_FAILED',
            errors: [{ field: 'description', code: 'Size', message: 'size' }],
          });
        }
        return json(USER_PRODUCT_MILK);
      }
      return undefined;
    });
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
    await fillRequiredFields(user, 'Producto con error');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('El nombre no puede superar los 128 caracteres.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Revisa los datos e inténtalo de nuevo.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Producto con error');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Revisa los datos e inténtalo de nuevo.')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Producto con error');
  });

  it.each([
    ['NAME_REQUIRED', 'Escribe un nombre.'],
    ['DEFAULT_UNIT_REQUIRED', 'Elige la unidad por defecto.'],
    ['CALORIES_PER_REQUIRED', 'Elige la unidad de las calorías.'],
    ['INVALID_CATEGORY', 'La categoría elegida ya no existe. Elige otra.'],
  ])('muestra el aviso de %s junto a su campo', async (code, expectedText) => {
    const user = userEvent.setup();
    formFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'POST') {
        return problem({ status: 400, code });
      }
      return undefined;
    });
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
    await fillRequiredFields(user, 'Producto');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText(expectedText)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nuevo producto propio' })).toBeInTheDocument();
  });

  it.each(['OWNER_MISMATCH', 'ACCESS_DENIED'])(
    'muestra error.forbidden bajo el formulario cuando guardar responde %s y conserva lo escrito',
    async (code) => {
      const user = userEvent.setup();
      formFetch((url, init) => {
        if (url.pathname === '/user-products' && init.method === 'POST') {
          return problem({ status: 403, code });
        }
        return undefined;
      });
      renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
      await fillRequiredFields(user, 'Producto propio');

      await user.click(screen.getByRole('button', { name: 'Guardar' }));

      expect(
        await screen.findByText('No puedes realizar esta operación porque no tienes permiso.'),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Nombre')).toHaveValue('Producto propio');
      expect(screen.getByRole('heading', { name: 'Nuevo producto propio' })).toBeInTheDocument();
    },
  );

  it('muestra los textos del formulario en los tres idiomas', async () => {
    formFetch(() => undefined);
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
    await screen.findByRole('heading', { name: 'Nuevo producto propio' });

    await changeLanguage('en');
    expect(await screen.findByRole('heading', { name: 'New own product' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();

    await changeLanguage('eu');
    expect(
      await screen.findByRole('heading', { name: 'Produktu propio berria' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Izena')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gorde' })).toBeInTheDocument();
  });

  it('muestra el aviso de límite de peticiones y el genérico con correlación sin reintentar', async () => {
    const user = userEvent.setup();
    let postCalls = 0;
    formFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'POST') {
        postCalls += 1;
        if (postCalls === 1) {
          return problem({
            status: 429,
            code: 'RATE_LIMIT_EXCEEDED',
            detail: 'server detail that must be hidden',
          });
        }
        return problem({
          status: 500,
          code: 'INTERNAL_ERROR',
          correlationId: 'correlacion-formulario',
        });
      }
      return undefined;
    });
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
    await fillRequiredFields(user, 'Producto con error');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText(
        'Has hecho demasiadas peticiones en poco tiempo. Espera un momento y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('server detail that must be hidden')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Producto con error');
    expect(postCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Identificador del error: correlacion-formulario')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Producto con error');
    expect(postCalls).toBe(2);
  });

  it('un 401 al cargar el producto muestra la sesión caducada y hace una sola petición', async () => {
    const fetchMock = formFetch((url, init) => {
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'GET') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });
    renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Editar producto propio' }),
    ).not.toBeInTheDocument();
    expect(requests(fetchMock, 'GET', `/user-products/${USER_PRODUCT_MILK.id}`)).toHaveLength(1);
  });

  it('muestra el error de red al cargar la edición sin correlación y permite reintentar', async () => {
    let loadCalls = 0;
    formFetch((url, init) => {
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && init.method === 'GET') {
        loadCalls += 1;
        if (loadCalls === 1) {
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return json(USER_PRODUCT_MILK);
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(
      await screen.findByText(
        'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Identificador del error:/)).not.toBeInTheDocument();
    expect(loadCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByLabelText('Nombre')).toHaveValue(USER_PRODUCT_MILK.name);
    expect(loadCalls).toBe(2);
  });

  it('un 401 al guardar cierra el formulario, no guarda, hace una sola petición y muestra la sesión caducada', async () => {
    const user = userEvent.setup();
    const fetchMock = formFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'POST') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
    await fillRequiredFields(user, 'Producto caducado');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Nuevo producto propio' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: '¿Descartar los cambios?' }),
    ).not.toBeInTheDocument();
    expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(1);
  });

  it('vuelve a Mis productos con el aviso si al cargar el producto no existe', async () => {
    formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        return problem({ status: 404, code: 'USER_PRODUCT_NOT_FOUND' });
      }
      if (url.pathname === '/user-products' && method === 'GET') {
        return userProductPageResponse([]);
      }
      return undefined;
    });
    const { router } = renderWithProviders({
      initialEntries: [`/productos/mis-productos/${USER_PRODUCT_MILK.id}`],
    });

    expect(
      await screen.findByText('No se ha encontrado el producto propio. Puede que se haya borrado.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/productos/mis-productos');
    });
    expect(await screen.findByRole('heading', { name: 'Mis productos' })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Editar producto propio' }),
    ).not.toBeInTheDocument();
  });

  it('vuelve a Mis productos con el aviso y retira la fila si al guardar el producto ya no existe', async () => {
    const user = userEvent.setup();
    let removed = false;
    const fetchMock = formFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url.pathname === '/user-products' && method === 'GET') {
        return userProductPageResponse(removed ? [] : [USER_PRODUCT_MILK]);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'GET') {
        return json(USER_PRODUCT_MILK);
      }
      if (url.pathname === `/user-products/${USER_PRODUCT_MILK.id}` && method === 'PATCH') {
        removed = true;
        return problem({ status: 404, code: 'USER_PRODUCT_NOT_FOUND' });
      }
      return undefined;
    });
    const { router } = renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar “Leche de casa”' }));
    const nameInput = await screen.findByLabelText('Nombre');
    await user.clear(nameInput);
    await user.type(nameInput, 'Nombre nuevo');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('No se ha encontrado el producto propio. Puede que se haya borrado.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/productos/mis-productos');
    });
    await waitFor(() => {
      expect(requests(fetchMock, 'GET', '/user-products')).toHaveLength(2);
    });
    expect(screen.queryByText(USER_PRODUCT_MILK.name)).not.toBeInTheDocument();
  });

  it('pide confirmación antes de descartar cambios al cancelar, guardar el foco en el diálogo y volver al formulario si se elige seguir', async () => {
    const user = userEvent.setup();
    const fetchMock = formFetch(() => undefined);
    const { router } = renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });

    const nameInput = await screen.findByLabelText('Nombre');
    await user.type(nameInput, 'Cambio sin guardar');
    const cancelButton = screen.getByRole('button', { name: 'Cancelar' });
    await user.click(cancelButton);

    const dialog = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' });
    expect(
      within(dialog).getByText('Si sales ahora, se perderán los datos que has cambiado.'),
    ).toBeInTheDocument();
    const keepButton = within(dialog).getByRole('button', { name: 'Seguir editando' });
    const discardButton = within(dialog).getByRole('button', { name: 'Descartar' });
    expect(keepButton).toHaveFocus();

    discardButton.focus();
    await user.tab();
    expect(keepButton).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(
      screen.queryByRole('dialog', { name: '¿Descartar los cambios?' }),
    ).not.toBeInTheDocument();
    expect(cancelButton).toHaveFocus();
    expect(router.state.location.pathname).toBe('/productos/mis-productos/nuevo');
    expect(nameInput).toHaveValue('Cambio sin guardar');

    await user.click(cancelButton);
    const secondDialog = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' });
    await user.click(within(secondDialog).getByRole('button', { name: 'Descartar' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/productos/mis-productos');
    });
    expect(requests(fetchMock, 'POST', '/user-products')).toHaveLength(0);
  });

  it('no pide confirmación al cancelar sin cambios', async () => {
    const user = userEvent.setup();
    formFetch(() => undefined);
    renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
    await screen.findByLabelText('Nombre');

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Mis productos' })).toBeInTheDocument();
  });

  it('pide confirmación al cambiar de sección o de vista con cambios sin guardar', async () => {
    const user = userEvent.setup();
    formFetch(() => undefined);
    const { router } = renderWithProviders({ initialEntries: ['/productos/mis-productos/nuevo'] });
    await user.type(await screen.findByLabelText('Nombre'), 'Cambio');

    await user.click(screen.getByRole('button', { name: 'Listas' }));
    let dialog = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' });
    await user.click(within(dialog).getByRole('button', { name: 'Seguir editando' }));
    expect(router.state.location.pathname).toBe('/productos/mis-productos/nuevo');

    await user.click(screen.getByRole('link', { name: 'Catálogo base' }));
    dialog = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' });
    await user.click(within(dialog).getByRole('button', { name: 'Descartar' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/productos/catalogo');
    });
  });

  it('en escritorio oculta la otra sección al abrir el formulario y la restaura al salir', async () => {
    stubMatchMedia(true);
    const user = userEvent.setup();
    formFetch((url, init) => {
      if (url.pathname === '/user-products' && init.method === 'GET') {
        return userProductPageResponse([USER_PRODUCT_MILK]);
      }
      return undefined;
    });
    renderWithProviders({ initialEntries: ['/productos/mis-productos'] });

    expect(await screen.findByText(USER_PRODUCT_MILK.name)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Listas' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nuevo producto' }));

    expect(
      await screen.findByRole('heading', { name: 'Nuevo producto propio' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Listas' })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(await screen.findByRole('region', { name: 'Listas' })).toBeInTheDocument();
  });

  it('es accesible en el formulario, con errores y con el diálogo de descarte abierto', async () => {
    const user = userEvent.setup();
    formFetch(() => undefined);
    const { container } = renderWithProviders({
      initialEntries: ['/productos/mis-productos/nuevo'],
    });
    await screen.findByRole('heading', { name: 'Nuevo producto propio' });

    await expectNoAccessibilityViolations(container);

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Escribe un nombre.')).toBeInTheDocument();
    await expectNoAccessibilityViolations(container);

    await user.type(screen.getByLabelText('Nombre'), 'Cambio');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' });
    expect(within(dialog).getByRole('button', { name: 'Descartar' })).toBeInTheDocument();
    await expectNoAccessibilityViolations(container);
  });
});
