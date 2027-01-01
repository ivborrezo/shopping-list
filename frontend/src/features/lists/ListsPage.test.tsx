import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '../../i18n';
import { expectNoAccessibilityViolations } from '../../test/a11y';
import { json, problem } from '../../test/fixtures/http';
import { baseProductPageResponse } from '../../test/fixtures/catalog';
import { listPageResponse, LIST_1, LIST_2, LIST_3 } from '../../test/fixtures/lists';
import { sessionOk, stubFetch } from '../../test/fixtures/session';
import { renderWithProviders } from '../../test/renderWithProviders';

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;

function listsFetch(handler: Handler) {
  return stubFetch((rawUrl, init) => {
    const url = new URL(rawUrl);
    const requestInit = init ?? {};
    const method = requestInit.method ?? 'GET';
    if (url.pathname === '/session' && method === 'GET') {
      return sessionOk();
    }
    if (url.pathname === '/base-products' && method === 'GET') {
      return baseProductPageResponse([]);
    }
    return handler(url, requestInit);
  });
}

function requestBody(init: RequestInit): unknown {
  return typeof init.body === 'string' ? JSON.parse(init.body) : null;
}

function listRequests(fetchMock: ReturnType<typeof vi.fn>): URL[] {
  return fetchMock.mock.calls
    .filter((call) => {
      const url = new URL(String(call[0]));
      return url.pathname === '/lists' && (call[1] as RequestInit | undefined)?.method === 'GET';
    })
    .map((call) => new URL(String(call[0])));
}

afterEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  await changeLanguage('es');
});

describe('ListsPage', () => {
  it('muestra el estado de carga y pide la primera página de 20', async () => {
    let resolveLists: ((response: Response) => void) | undefined;
    const fetchMock = listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return new Promise<Response>((resolve) => {
          resolveLists = resolve;
        });
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText('Cargando tus listas…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nueva lista' })).not.toBeInTheDocument();
    const initialRequests = await waitFor(() => {
      const requests = listRequests(fetchMock);
      expect(requests).toHaveLength(1);
      return requests;
    });
    expect(initialRequests[0]?.searchParams.get('page')).toBe('0');
    expect(initialRequests[0]?.searchParams.get('size')).toBe('20');

    resolveLists?.(listPageResponse([LIST_1]));

    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    expect(screen.queryByText('Cargando tus listas…')).not.toBeInTheDocument();
  });

  it('muestra el estado vacío y permite crear una lista', async () => {
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([]);
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText('Todavía no tienes listas')).toBeInTheDocument();
    expect(screen.getByText('Crea una para empezar a preparar tu compra.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva lista' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
  });

  it('muestra el error de carga con reintento manual', async () => {
    let listCalls = 0;
    const fetchMock = listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        listCalls += 1;
        if (listCalls === 1) {
          return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
        }
        return listPageResponse([LIST_1]);
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });

    expect(
      await screen.findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva lista' })).toBeInTheDocument();
    expect(screen.queryByText(/Identificador del error:/)).not.toBeInTheDocument();
    expect(listCalls).toBe(1);

    const heading = screen.getByRole('heading', { name: 'Mis listas' });
    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(heading).toHaveFocus();

    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    expect(heading).toHaveFocus();
    expect(listCalls).toBe(2);
    expect(listRequests(fetchMock)).toHaveLength(2);
  });

  it('muestra error de red al cargar sin identificador de correlación', async () => {
    let listCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        listCalls += 1;
        if (listCalls === 1) {
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return listPageResponse([LIST_1]);
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });

    expect(
      await screen.findByText(
        'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Identificador del error:/)).not.toBeInTheDocument();
    expect(listCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
  });

  it('cada lista tiene la acción de abrir con su nombre y dirección, y conserva renombrar y borrar', async () => {
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1, LIST_2]);
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    for (const [index, list] of [LIST_1, LIST_2].entries()) {
      const row = rows[index]!;
      const openLink = within(row).getByRole('link', {
        name: `Abrir lista “${list.name}”`,
      });
      expect(openLink).toHaveAttribute('href', `/listas/${list.id}`);
      expect(within(row).getByRole('button', { name: 'Renombrar' })).toBeInTheDocument();
      expect(
        within(row).getByRole('button', { name: `Borrar lista “${list.name}”` }),
      ).toBeInTheDocument();
    }
  });

  it('muestra las listas en el orden recibido y carga la página siguiente al pedirla', async () => {
    const fetchMock = listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return listPageResponse([LIST_1, LIST_2], {
            page: 0,
            size: 20,
            totalElements: 21,
          });
        }
        if (page === 1) {
          return listPageResponse([LIST_3], { page: 1, size: 20, totalElements: 21 });
        }
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    const initialItems = screen.getAllByRole('listitem');
    expect(initialItems).toHaveLength(2);
    expect(initialItems[0]).toHaveTextContent(LIST_1.name);
    expect(initialItems[1]).toHaveTextContent(LIST_2.name);
    expect(screen.getByRole('button', { name: 'Cargar más resultados' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));

    expect(await screen.findByText(LIST_3.name)).toBeInTheDocument();
    const allItems = screen.getAllByRole('listitem');
    expect(allItems).toHaveLength(3);
    expect(allItems[0]).toHaveTextContent(LIST_1.name);
    expect(allItems[1]).toHaveTextContent(LIST_2.name);
    expect(allItems[2]).toHaveTextContent(LIST_3.name);
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByRole('listitem').at(-1)).toHaveFocus();
    });
    const requests = listRequests(fetchMock);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.searchParams.get('page')).toBe('1');
    expect(requests[1]?.searchParams.get('size')).toBe('20');
  });

  it('muestra el error de la página siguiente junto al botón y permite reintentar', async () => {
    let pageOneCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return listPageResponse([LIST_1, LIST_2], {
            page: 0,
            size: 20,
            totalElements: 21,
          });
        }
        if (page === 1) {
          pageOneCalls += 1;
          if (pageOneCalls === 1) {
            return problem({
              status: 500,
              code: 'INTERNAL_ERROR',
              correlationId: 'correlacion-500',
            });
          }
          return listPageResponse([LIST_3], { page: 1, size: 20, totalElements: 21 });
        }
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });

    await screen.findByText(LIST_1.name);
    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));

    expect(
      await screen.findByText('Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Identificador del error: correlacion-500')).toBeInTheDocument();
    expect(screen.getByText(LIST_1.name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cargar más resultados' })).toBeEnabled();
    expect(pageOneCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));

    expect(await screen.findByText(LIST_3.name)).toBeInTheDocument();
    expect(pageOneCalls).toBe(2);
    expect(
      screen.queryByText('Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
  });

  it('muestra el estado en curso de Cargar más resultados sin repetir la petición', async () => {
    let resolvePage: ((response: Response) => void) | undefined;
    let pageOneCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          return listPageResponse([LIST_1, LIST_2], {
            page: 0,
            size: 20,
            totalElements: 21,
          });
        }
        if (page === 1) {
          pageOneCalls += 1;
          return new Promise<Response>((resolve) => {
            resolvePage = resolve;
          });
        }
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    const loadMore = screen.getByRole('button', { name: 'Cargar más resultados' });
    await user.click(loadMore);

    expect(loadMore).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    await user.click(loadMore);
    expect(pageOneCalls).toBe(1);

    resolvePage?.(listPageResponse([LIST_3], { page: 1, size: 20, totalElements: 21 }));

    expect(await screen.findByText(LIST_3.name)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('descarta la respuesta obsoleta de la página siguiente al recargar', async () => {
    let resolveStalePage: ((response: Response) => void) | undefined;
    let staleSignal: AbortSignal | undefined;
    let pageZeroCalls = 0;
    let currentName = LIST_1.name;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        const page = Number(url.searchParams.get('page'));
        if (page === 0) {
          pageZeroCalls += 1;
          return listPageResponse([{ ...LIST_1, name: currentName }], {
            page: 0,
            size: 20,
            totalElements: pageZeroCalls === 1 ? 21 : 1,
          });
        }
        if (page === 1) {
          staleSignal = init.signal ?? undefined;
          return new Promise<Response>((resolve) => {
            resolveStalePage = resolve;
          });
        }
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'PATCH') {
        const body = requestBody(init) as { name: string };
        currentName = body.name;
        return json({ ...LIST_1, name: currentName, items: [] });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });

    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más resultados' }));
    expect(staleSignal?.aborted).toBe(false);

    await user.click(
      within(screen.getByRole('listitem')).getByRole('button', { name: 'Renombrar' }),
    );
    const input = screen.getByLabelText('Nombre de la lista');
    await user.clear(input);
    await user.type(input, 'Compra renombrada');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Compra renombrada')).toBeInTheDocument();
    expect(staleSignal?.aborted).toBe(true);

    resolveStalePage?.(listPageResponse([LIST_3], { page: 1, size: 20, totalElements: 21 }));
    await waitFor(() => {
      expect(screen.queryByText(LIST_3.name)).not.toBeInTheDocument();
    });
    expect(screen.getByText('Compra renombrada')).toBeInTheDocument();
  });

  it('crea una lista con un nombre válido y recarga desde la primera página', async () => {
    let created = false;
    let postBody: unknown;
    const createName = 'Compra nueva';
    const createdList = { ...LIST_1, name: createName };
    const fetchMock = listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return created
          ? listPageResponse([createdList], { totalElements: 1 })
          : listPageResponse([]);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        postBody = requestBody(init);
        created = true;
        return json({ ...createdList, items: [] }, { status: 201 });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');

    await user.click(screen.getByRole('button', { name: 'Nueva lista' }));
    await user.type(screen.getByLabelText('Nombre de la lista'), createName);
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText(createName)).toBeInTheDocument();
    expect(postBody).toEqual({ name: createName });
    expect(screen.queryByLabelText('Nombre de la lista')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Mis listas' })).toHaveFocus();
    });
    const requests = listRequests(fetchMock);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.searchParams.get('page')).toBe('0');
    expect(requests[1]?.searchParams.get('size')).toBe('20');
  });

  it('acepta un nombre de exactamente 128 caracteres al crear', async () => {
    const longName = 'a'.repeat(128);
    let postBody: unknown;
    const createdList = { ...LIST_1, name: longName };
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse(postBody ? [createdList] : []);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        postBody = requestBody(init);
        return json({ ...createdList, items: [] }, { status: 201 });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');
    await user.click(screen.getByRole('button', { name: 'Nueva lista' }));
    await user.type(screen.getByLabelText('Nombre de la lista'), longName);
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText(longName)).toBeInTheDocument();
    expect(postBody).toEqual({ name: longName });
    expect(
      screen.queryByText('El nombre de la lista no puede superar los 128 caracteres.'),
    ).not.toBeInTheDocument();
  });

  it('valida en cliente el nombre al salir, al escribir y al guardar sin lanzar peticiones', async () => {
    let postCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([]);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        postCalls += 1;
        return problem({ status: 400, code: 'VALIDATION_FAILED' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');
    const newButton = screen.getByRole('button', { name: 'Nueva lista' });
    await user.click(newButton);

    const input = screen.getByLabelText('Nombre de la lista');
    await user.click(input);
    await user.tab();
    expect(await screen.findByText('Escribe un nombre para la lista.')).toBeInTheDocument();

    await user.type(input, '   ');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Escribe un nombre para la lista.')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'a'.repeat(129));
    expect(
      await screen.findByText('El nombre de la lista no puede superar los 128 caracteres.'),
    ).toBeInTheDocument();
    expect(postCalls).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Nombre de la lista')).not.toBeInTheDocument();
    expect(newButton).toHaveFocus();
  });

  it('valida el cambio de nombre sin petición y conserva el nombre anterior de la lista', async () => {
    const patchBodies: unknown[] = [];
    let current = LIST_1;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([current]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'PATCH') {
        const body = requestBody(init) as { name: string };
        patchBodies.push(body);
        current = { ...current, name: body.name };
        return json({ ...current, items: [] });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();

    const listItem = screen.getByRole('listitem');
    await user.click(within(listItem).getByRole('button', { name: 'Renombrar' }));

    const input = screen.getByLabelText('Nombre de la lista');
    expect(input).toHaveValue(LIST_1.name);
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Escribe un nombre para la lista.')).toBeInTheDocument();
    expect(patchBodies).toHaveLength(0);
    expect(screen.getByText(LIST_1.name)).toBeInTheDocument();

    await user.type(input, 'a'.repeat(129));
    expect(
      await screen.findByText('El nombre de la lista no puede superar los 128 caracteres.'),
    ).toBeInTheDocument();
    expect(patchBodies).toHaveLength(0);
    await user.clear(input);

    await user.type(input, 'Compra actualizada');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Compra actualizada')).toBeInTheDocument();
    expect(patchBodies).toEqual([{ name: 'Compra actualizada' }]);
    expect(screen.queryByLabelText('Nombre de la lista')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Mis listas' })).toHaveFocus();
    });
  });

  it('acepta un nombre de exactamente 128 caracteres al renombrar', async () => {
    const longName = 'b'.repeat(128);
    const patchBodies: unknown[] = [];
    let current = LIST_1;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([current]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'PATCH') {
        const body = requestBody(init) as { name: string };
        patchBodies.push(body);
        current = { ...current, name: body.name };
        return json({ ...current, items: [] });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    await user.click(
      within(screen.getByRole('listitem')).getByRole('button', { name: 'Renombrar' }),
    );
    const input = screen.getByLabelText('Nombre de la lista');
    await user.clear(input);
    await user.type(input, longName);
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText(longName)).toBeInTheDocument();
    expect(patchBodies).toEqual([{ name: longName }]);
    expect(
      screen.queryByText('El nombre de la lista no puede superar los 128 caracteres.'),
    ).not.toBeInTheDocument();
  });

  it('al cancelar el renombrado devuelve el foco al botón que lo abrió', async () => {
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    const renameButton = within(screen.getByRole('listitem')).getByRole('button', {
      name: 'Renombrar',
    });
    await user.click(renameButton);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Nombre de la lista')).not.toBeInTheDocument();
    expect(renameButton).toHaveFocus();
  });

  it.each(['OWNER_MISMATCH', 'ACCESS_DENIED'])(
    'muestra aviso de permiso al renombrar con %s y conserva la lista y lo escrito',
    async (code) => {
      let patchCalls = 0;
      listsFetch((url, init) => {
        if (url.pathname === '/lists' && init.method === 'GET') {
          return listPageResponse([LIST_1]);
        }
        if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'PATCH') {
          patchCalls += 1;
          return problem({ status: 403, code });
        }
        return new Response(null, { status: 404 });
      });

      const user = userEvent.setup();
      renderWithProviders({ initialEntries: ['/listas'] });
      await screen.findByText(LIST_1.name);
      await user.click(
        within(screen.getByRole('listitem')).getByRole('button', { name: 'Renombrar' }),
      );
      const input = screen.getByLabelText('Nombre de la lista');
      await user.clear(input);
      await user.type(input, 'Nombre rechazado');
      await user.click(screen.getByRole('button', { name: 'Guardar' }));

      expect(
        await screen.findByText('No puedes realizar esta operación porque no tienes permiso.'),
      ).toBeInTheDocument();
      expect(screen.getByText(LIST_1.name)).toBeInTheDocument();
      expect(input).toHaveValue('Nombre rechazado');
      expect(patchCalls).toBe(1);
    },
  );

  it('muestra el aviso de lista inexistente y vuelve a pedir las listas', async () => {
    let listCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        listCalls += 1;
        return listCalls === 1 ? listPageResponse([LIST_1]) : listPageResponse([]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'PATCH') {
        return problem({ status: 404, code: 'LIST_NOT_FOUND' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(
      within(screen.getByRole('listitem')).getByRole('button', { name: 'Renombrar' }),
    );
    const input = screen.getByLabelText('Nombre de la lista');
    await user.clear(input);
    await user.type(input, 'Otro nombre');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('No se ha encontrado la lista. Puede que se haya borrado.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
    await waitFor(() => {
      expect(screen.queryByText(LIST_1.name)).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Nombre de la lista')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mis listas' })).toHaveFocus();
  });

  it('abre el diálogo de borrado, atrapa el foco, cierra con Escape y solo borra al confirmar', async () => {
    let deleteCalls = 0;
    let listPresent = true;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse(listPresent ? [LIST_1] : []);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'DELETE') {
        deleteCalls += 1;
        listPresent = false;
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    const { container } = renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);

    const deleteButton = screen.getByRole('button', {
      name: 'Borrar lista “Compra semanal”',
    });
    await user.click(deleteButton);

    let dialog = await screen.findByRole('dialog', {
      name: '¿Borrar “Compra semanal”?',
    });
    expect(
      within(dialog).getByText(
        'También se borrarán todos los productos que contiene. Esta acción no se puede deshacer.',
      ),
    ).toBeInTheDocument();
    expect(deleteCalls).toBe(0);
    const cancelButton = within(dialog).getByRole('button', { name: 'No borrar' });
    const confirmButton = within(dialog).getByRole('button', { name: 'Borrar lista' });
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
    dialog = await screen.findByRole('dialog', { name: '¿Borrar “Compra semanal”?' });
    await user.click(within(dialog).getByRole('button', { name: 'No borrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteCalls).toBe(0);

    await user.click(deleteButton);
    dialog = await screen.findByRole('dialog', { name: '¿Borrar “Compra semanal”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar lista' }));

    await waitFor(() => {
      expect(deleteCalls).toBe(1);
    });
    expect(await screen.findByText('Todavía no tienes listas')).toBeInTheDocument();
    expect(screen.queryByText(LIST_1.name)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Mis listas' })).toHaveFocus();
    });
  });

  it('muestra el error de permiso dentro del diálogo de borrado y conserva la lista', async () => {
    let deleteCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'DELETE') {
        deleteCalls += 1;
        return problem({ status: 403, code: 'OWNER_MISMATCH' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(screen.getByRole('button', { name: 'Borrar lista “Compra semanal”' }));
    const dialog = await screen.findByRole('dialog', {
      name: '¿Borrar “Compra semanal”?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar lista' }));

    expect(
      await within(dialog).findByText(
        'No puedes realizar esta operación porque no tienes permiso.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(LIST_1.name)).toBeInTheDocument();
    expect(deleteCalls).toBe(1);

    await user.click(within(dialog).getByRole('button', { name: 'No borrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra el aviso de permiso al borrar con ACCESS_DENIED y conserva la lista', async () => {
    let deleteCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'DELETE') {
        deleteCalls += 1;
        return problem({ status: 403, code: 'ACCESS_DENIED' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(screen.getByRole('button', { name: 'Borrar lista “Compra semanal”' }));
    const dialog = await screen.findByRole('dialog', {
      name: '¿Borrar “Compra semanal”?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar lista' }));

    expect(
      await within(dialog).findByText(
        'No puedes realizar esta operación porque no tienes permiso.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(LIST_1.name)).toBeInTheDocument();
    expect(deleteCalls).toBe(1);
  });

  it('muestra el aviso de error de red al borrar y conserva la lista', async () => {
    let deleteCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'DELETE') {
        deleteCalls += 1;
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(screen.getByRole('button', { name: 'Borrar lista “Compra semanal”' }));
    const dialog = await screen.findByRole('dialog', {
      name: '¿Borrar “Compra semanal”?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar lista' }));

    expect(
      await within(dialog).findByText(
        'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(LIST_1.name)).toBeInTheDocument();
    expect(deleteCalls).toBe(1);
  });

  it('muestra LIST_NOT_FOUND al borrar, recarga las listas y mantiene el diálogo abierto', async () => {
    let listCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        listCalls += 1;
        return listCalls === 1 ? listPageResponse([LIST_1]) : listPageResponse([]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'DELETE') {
        return problem({ status: 404, code: 'LIST_NOT_FOUND' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(screen.getByRole('button', { name: 'Borrar lista “Compra semanal”' }));
    const dialog = await screen.findByRole('dialog', {
      name: '¿Borrar “Compra semanal”?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar lista' }));

    expect(
      await within(dialog).findByText('No se ha encontrado la lista. Puede que se haya borrado.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
    await waitFor(() => {
      expect(screen.queryByText(LIST_1.name)).not.toBeInTheDocument();
    });

    await user.click(within(dialog).getByRole('button', { name: 'No borrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mis listas' })).toHaveFocus();
  });

  it('asocia al campo los errores por campo de VALIDATION_FAILED sin mostrar texto del servidor', async () => {
    let postCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([]);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        postCalls += 1;
        return problem({
          status: 400,
          code: 'VALIDATION_FAILED',
          errors: [{ field: 'name', code: 'Size', message: 'size must be between 1 and 128' }],
        });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');
    await user.click(screen.getByRole('button', { name: 'Nueva lista' }));
    const input = screen.getByLabelText('Nombre de la lista');
    await user.type(input, 'Nombre válido');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('El nombre de la lista no puede superar los 128 caracteres.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('size must be between 1 and 128')).not.toBeInTheDocument();
    expect(input).toHaveValue('Nombre válido');
    expect(postCalls).toBe(1);
  });

  it('asocia el código Pattern de VALIDATION_FAILED al error de nombre requerido', async () => {
    let patchCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'PATCH') {
        patchCalls += 1;
        return problem({
          status: 400,
          code: 'VALIDATION_FAILED',
          errors: [{ field: 'name', code: 'Pattern', message: 'must not be blank' }],
        });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(
      within(screen.getByRole('listitem')).getByRole('button', { name: 'Renombrar' }),
    );
    const input = screen.getByLabelText('Nombre de la lista');
    await user.clear(input);
    await user.type(input, 'Nombre válido');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Escribe un nombre para la lista.')).toBeInTheDocument();
    expect(screen.queryByText('must not be blank')).not.toBeInTheDocument();
    expect(input).toHaveValue('Nombre válido');
    expect(patchCalls).toBe(1);
  });

  it('muestra bajo el formulario VALIDATION_FAILED sin errores por campo', async () => {
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([]);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        return problem({ status: 400, code: 'VALIDATION_FAILED' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');
    await user.click(screen.getByRole('button', { name: 'Nueva lista' }));
    const input = screen.getByLabelText('Nombre de la lista');
    await user.type(input, 'Nombre válido');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Revisa los datos e inténtalo de nuevo.')).toBeInTheDocument();
    expect(input).toHaveValue('Nombre válido');
  });

  it('muestra el error genérico con correlación y conserva lo escrito', async () => {
    let postCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([]);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        postCalls += 1;
        return problem({
          status: 500,
          code: 'INTERNAL_ERROR',
          correlationId: 'correlacion-xyz',
        });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');
    await user.click(screen.getByRole('button', { name: 'Nueva lista' }));
    const input = screen.getByLabelText('Nombre de la lista');
    await user.type(input, 'Compra');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Identificador del error: correlacion-xyz')).toBeInTheDocument();
    expect(input).toHaveValue('Compra');
    expect(postCalls).toBe(1);
  });

  it('muestra el aviso de límite de peticiones y conserva lo escrito', async () => {
    let postCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([]);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        postCalls += 1;
        return problem({ status: 429, code: 'RATE_LIMIT_EXCEEDED' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');
    await user.click(screen.getByRole('button', { name: 'Nueva lista' }));
    const input = screen.getByLabelText('Nombre de la lista');
    await user.type(input, 'Compra');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText(
        'Has hecho demasiadas peticiones en poco tiempo. Espera un momento y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(input).toHaveValue('Compra');
    expect(postCalls).toBe(1);
  });

  it('muestra el aviso de error de red al guardar sin reintentar automáticamente', async () => {
    let postCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([]);
      }
      if (url.pathname === '/lists' && init.method === 'POST') {
        postCalls += 1;
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText('Todavía no tienes listas');
    await user.click(screen.getByRole('button', { name: 'Nueva lista' }));
    const input = screen.getByLabelText('Nombre de la lista');
    await user.type(input, 'Compra');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText(
        'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(input).toHaveValue('Compra');
    expect(postCalls).toBe(1);
  });

  it('un 401 en una operación retira los datos y muestra la sesión caducada', async () => {
    let patchCalls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'PATCH') {
        patchCalls += 1;
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(
      within(screen.getByRole('listitem')).getByRole('button', { name: 'Renombrar' }),
    );
    const input = screen.getByLabelText('Nombre de la lista');
    await user.clear(input);
    await user.type(input, 'Nombre nuevo');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(LIST_1.name)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nombre de la lista')).not.toBeInTheDocument();
    expect(patchCalls).toBe(1);
  });

  it('un 401 al cargar las listas muestra la sesión caducada', async () => {
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Cargando tus listas…')).not.toBeInTheDocument();
  });

  it('cancela con AbortController la petición en curso al desmontar la pantalla', async () => {
    let requestSignal: AbortSignal | undefined;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        requestSignal = init.signal ?? undefined;
        return new Promise<Response>(() => {});
      }
      return new Response(null, { status: 404 });
    });

    const { unmount } = renderWithProviders({ initialEntries: ['/listas'] });

    await waitFor(() => {
      expect(requestSignal).toBeDefined();
    });
    expect(requestSignal?.aborted).toBe(false);

    unmount();

    expect(requestSignal?.aborted).toBe(true);
  });

  it('cambia los textos de la pantalla al idioma de la interfaz', async () => {
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      return new Response(null, { status: 404 });
    });

    renderWithProviders({ initialEntries: ['/listas'] });
    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();

    await changeLanguage('en');
    expect(await screen.findByRole('heading', { name: 'My lists' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New list' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open list “Compra semanal”' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delete list “Compra semanal”' }),
    ).toBeInTheDocument();

    await changeLanguage('eu');
    expect(await screen.findByRole('heading', { name: 'Nire zerrendak' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zerrenda berria' })).toBeInTheDocument();
  });

  it('muestra el aviso de límite de peticiones en inglés y sin texto del servidor', async () => {
    await changeLanguage('en');
    let calls = 0;
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        calls += 1;
        if (calls === 1) {
          return problem({
            status: 429,
            code: 'RATE_LIMIT_EXCEEDED',
            detail: 'server detail that must be hidden',
          });
        }
        return listPageResponse([LIST_1]);
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderWithProviders({ initialEntries: ['/listas'] });

    expect(
      await screen.findByText(
        'You have made too many requests in a short time. Wait a moment and try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('server detail that must be hidden')).not.toBeInTheDocument();
    expect(screen.queryByText(/Error ID:/)).not.toBeInTheDocument();
    expect(calls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(LIST_1.name)).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('es accesible con el formulario abierto y con un error de validación', async () => {
    listsFetch((url, init) => {
      if (url.pathname === '/lists' && init.method === 'GET') {
        return listPageResponse([LIST_1]);
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    const { container } = renderWithProviders({ initialEntries: ['/listas'] });
    await screen.findByText(LIST_1.name);
    await user.click(
      within(screen.getByRole('listitem')).getByRole('button', { name: 'Renombrar' }),
    );
    const input = screen.getByLabelText('Nombre de la lista');
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText('Escribe un nombre para la lista.');

    await expectNoAccessibilityViolations(container);
  });
});
