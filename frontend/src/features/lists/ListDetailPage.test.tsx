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
import {
  LIST_1,
  LIST_ITEM_BREAD,
  LIST_ITEM_MILK,
  LIST_ITEM_OWN_MILK,
  listPageResponse,
  makeListItem,
  shoppingList,
} from '../../test/fixtures/lists';
import { sessionOk, stubFetch } from '../../test/fixtures/session';
import { userProductPageResponse } from '../../test/fixtures/userProducts';
import { renderWithProviders } from '../../test/renderWithProviders';
import * as listsApi from '../../api/lists';

vi.mock('../../api/lists', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/lists')>();
  return {
    ...actual,
    getList: vi.fn((...args: Parameters<typeof actual.getList>) => actual.getList(...args)),
  };
});

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;

function detailFetch(handler: Handler) {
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
    if (url.pathname === '/lists' && method === 'GET') {
      return listPageResponse([LIST_1]);
    }
    if (url.pathname === '/base-products' && method === 'GET') {
      return baseProductPageResponse([]);
    }
    if (url.pathname === '/user-products' && method === 'GET') {
      return userProductPageResponse([]);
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

function itemRow(name: string): HTMLElement {
  const row = screen.getByText(name).closest('li');
  if (row === null) {
    throw new Error(`No se encontró la fila de ${name}`);
  }
  return row;
}

function renderDetail(id = LIST_1.id) {
  return renderWithProviders({ initialEntries: [`/listas/${id}`] });
}

afterEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  await changeLanguage('es');
});

describe('ListDetailPage', () => {
  it('muestra la carga, el nombre, los ítems pendientes y la acción de volver a mis listas', async () => {
    let resolveList: ((response: Response) => void) | undefined;
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return new Promise<Response>((resolve) => {
          resolveList = resolve;
        });
      }
      return undefined;
    });

    renderDetail();

    expect(await screen.findByRole('link', { name: 'Volver a mis listas' })).toBeInTheDocument();
    await waitFor(() => {
      expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(1);
    });
    expect(screen.getByText('Cargando…')).toBeInTheDocument();

    resolveList?.(json(shoppingList(LIST_1, [LIST_ITEM_MILK, LIST_ITEM_BREAD])));

    expect(await screen.findByRole('heading', { name: LIST_1.name })).toBeInTheDocument();
    expect(itemRow(LIST_ITEM_MILK.displayName)).toBeInTheDocument();
    expect(within(itemRow(LIST_ITEM_MILK.displayName)).getByText('Pendiente')).toBeInTheDocument();
    expect(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Comprado: “${LIST_ITEM_MILK.displayName}”`,
      }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Quitar “${LIST_ITEM_MILK.displayName}” de la lista`,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Ocultar elementos marcados' }),
    ).not.toBeInTheDocument();
  });

  it('muestra la lista vacía con su aviso y el botón de añadir productos', async () => {
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, []));
      }
      return undefined;
    });

    renderDetail();

    expect(await screen.findByRole('heading', { name: LIST_1.name })).toBeInTheDocument();
    expect(screen.getByText('Esta lista está vacía')).toBeInTheDocument();
    expect(
      screen.getByText('Añade productos del catálogo base o de tus productos.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Añadir productos' })).toBeInTheDocument();
  });

  it('muestra primero los pendientes y después los comprados, con el divisor desplegado y plegable', async () => {
    const purchasedMilk = { ...LIST_ITEM_MILK, id: 'comprado-1', purchased: true };
    const purchasedBread = { ...LIST_ITEM_BREAD, id: 'comprado-2', purchased: true };
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_OWN_MILK, purchasedMilk, purchasedBread]));
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_OWN_MILK.displayName);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(LIST_ITEM_OWN_MILK.displayName);
    expect(rows[1]).toHaveTextContent(purchasedMilk.displayName);
    expect(rows[2]).toHaveTextContent(purchasedBread.displayName);
    expect(within(itemRow(purchasedMilk.displayName)).getByText('Comprado')).toBeInTheDocument();
    expect(
      within(itemRow(purchasedMilk.displayName)).getByRole('button', {
        name: `Comprado: “${purchasedMilk.displayName}”`,
      }),
    ).toHaveAttribute('aria-pressed', 'true');

    const divider = screen.getByRole('button', { name: 'Ocultar elementos marcados' });
    expect(divider).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(purchasedBread.displayName)).toBeInTheDocument();

    await user.click(divider);

    const collapsed = screen.getByRole('button', { name: 'Mostrar elementos marcados' });
    expect(collapsed).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(purchasedMilk.displayName)).not.toBeInTheDocument();
    expect(screen.queryByText(purchasedBread.displayName)).not.toBeInTheDocument();

    await user.click(collapsed);

    expect(screen.getByRole('button', { name: 'Ocultar elementos marcados' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByText(purchasedBread.displayName)).toBeInTheDocument();
  });

  it('al marcar un ítem envía purchased true, lo recoloca por addedAt sin volver a pedir la lista y restaura el foco', async () => {
    const purchasedBread = { ...LIST_ITEM_BREAD, id: 'comprado-1', purchased: true };
    let resolvePatch: ((response: Response) => void) | undefined;
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK, purchasedBread]));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'PATCH'
      ) {
        return new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    const toggleName = `Comprado: “${LIST_ITEM_MILK.displayName}”`;
    const toggle = within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
      name: toggleName,
    });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);

    expect(screen.getByText(LIST_ITEM_MILK.displayName)).toBeInTheDocument();
    const pendingToggle = within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
      name: toggleName,
    });
    expect(pendingToggle).toHaveAttribute('aria-disabled', 'true');
    expect(pendingToggle).toHaveAttribute('aria-busy', 'true');
    const patchRequests = requests(
      fetchMock,
      'PATCH',
      `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`,
    );
    expect(patchRequests).toHaveLength(1);
    expect(requestBody(patchRequests[0]!)).toEqual({ purchased: true });

    resolvePatch?.(json({ ...LIST_ITEM_MILK, purchased: true }));

    await waitFor(() => {
      expect(within(itemRow(LIST_ITEM_MILK.displayName)).getByText('Comprado')).toBeInTheDocument();
    });
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(LIST_ITEM_MILK.displayName);
    expect(rows[1]).toHaveTextContent(purchasedBread.displayName);
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Ocultar elementos marcados' })).toBeInTheDocument();
    const movedToggle = within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
      name: toggleName,
    });
    expect(movedToggle).toHaveAttribute('aria-pressed', 'true');
    expect(movedToggle).toHaveFocus();
  });

  it('al desmarcar un ítem envía purchased false, lo devuelve a pendientes por addedAt y restaura el foco', async () => {
    const pendingEarly = makeListItem(1, {
      id: 'pendiente-1',
      displayName: 'Leche',
      addedAt: '2026-01-01T10:00:00Z',
    });
    const purchasedMiddle = makeListItem(2, {
      id: 'comprado-1',
      displayName: 'Pan',
      addedAt: '2026-01-01T10:01:00Z',
      purchased: true,
    });
    const pendingLate = makeListItem(3, {
      id: 'pendiente-3',
      displayName: 'Huevos',
      addedAt: '2026-01-01T10:02:00Z',
    });
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [pendingEarly, pendingLate, purchasedMiddle]));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${purchasedMiddle.id}` &&
        init.method === 'PATCH'
      ) {
        return json({ ...purchasedMiddle, purchased: false });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(purchasedMiddle.displayName);
    const toggleName = `Comprado: “${purchasedMiddle.displayName}”`;
    const toggle = within(itemRow(purchasedMiddle.displayName)).getByRole('button', {
      name: toggleName,
    });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);

    await waitFor(() => {
      expect(
        within(itemRow(purchasedMiddle.displayName)).getByText('Pendiente'),
      ).toBeInTheDocument();
    });
    const patchRequests = requests(
      fetchMock,
      'PATCH',
      `/lists/${LIST_1.id}/items/${purchasedMiddle.id}`,
    );
    expect(patchRequests).toHaveLength(1);
    expect(requestBody(patchRequests[0]!)).toEqual({ purchased: false });
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(pendingEarly.displayName);
    expect(rows[1]).toHaveTextContent(purchasedMiddle.displayName);
    expect(rows[2]).toHaveTextContent(pendingLate.displayName);
    expect(
      screen.queryByRole('button', { name: 'Ocultar elementos marcados' }),
    ).not.toBeInTheDocument();
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(1);
    const movedToggle = within(itemRow(purchasedMiddle.displayName)).getByRole('button', {
      name: toggleName,
    });
    expect(movedToggle).toHaveAttribute('aria-pressed', 'false');
    expect(movedToggle).toHaveFocus();
  });

  it('mantiene el orden recibido en los empates de addedAt al alternar un ítem', async () => {
    const first = makeListItem(1, {
      id: 'item-a',
      displayName: 'A',
      addedAt: '2026-01-01T10:00:00Z',
    });
    const second = makeListItem(2, {
      id: 'item-b',
      displayName: 'B',
      addedAt: '2026-01-01T10:00:00Z',
    });
    const purchased = makeListItem(3, {
      id: 'item-c',
      displayName: 'C',
      addedAt: '2026-01-01T10:00:00Z',
      purchased: true,
    });
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [first, second, purchased]));
      }
      if (url.pathname === `/lists/${LIST_1.id}/items/${first.id}` && init.method === 'PATCH') {
        const purchasedValue =
          typeof init.body === 'string'
            ? (JSON.parse(init.body) as { purchased: boolean }).purchased
            : false;
        return json({ ...first, purchased: purchasedValue });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(first.displayName);
    const toggle = within(itemRow(first.displayName)).getByRole('button', {
      name: `Comprado: “${first.displayName}”`,
    });
    await user.click(toggle);
    await waitFor(() => {
      expect(within(itemRow(first.displayName)).getByText('Comprado')).toBeInTheDocument();
    });
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      expect.stringContaining(second.displayName),
      expect.stringContaining(first.displayName),
      expect.stringContaining(purchased.displayName),
    ]);

    await user.click(
      within(itemRow(first.displayName)).getByRole('button', {
        name: `Comprado: “${first.displayName}”`,
      }),
    );
    await waitFor(() => {
      expect(within(itemRow(first.displayName)).getByText('Pendiente')).toBeInTheDocument();
    });
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      expect.stringContaining(first.displayName),
      expect.stringContaining(second.displayName),
      expect.stringContaining(purchased.displayName),
    ]);
  });

  it('opera el divisor con teclado y solo apunta al listado cuando está desplegado', async () => {
    const purchasedBread = { ...LIST_ITEM_BREAD, id: 'comprado-1', purchased: true };
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK, purchasedBread]));
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    const pendingRemove = within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
      name: `Quitar “${LIST_ITEM_MILK.displayName}” de la lista`,
    });
    pendingRemove.focus();
    await user.tab();
    const divider = screen.getByRole('button', { name: 'Ocultar elementos marcados' });
    expect(divider).toHaveFocus();
    const controlsId = divider.getAttribute('aria-controls');
    expect(controlsId).not.toBeNull();
    expect(document.getElementById(controlsId ?? '')).not.toBeNull();

    await user.keyboard('{Enter}');

    const collapsed = screen.getByRole('button', { name: 'Mostrar elementos marcados' });
    expect(collapsed).toHaveFocus();
    expect(collapsed).toHaveAttribute('aria-expanded', 'false');
    expect(collapsed).not.toHaveAttribute('aria-controls');
    expect(screen.queryByText(purchasedBread.displayName)).not.toBeInTheDocument();

    await user.keyboard(' ');

    const expanded = screen.getByRole('button', { name: 'Ocultar elementos marcados' });
    expect(expanded).toHaveFocus();
    expect(expanded).toHaveAttribute('aria-expanded', 'true');
    expect(expanded).toHaveAttribute('aria-controls', controlsId);
    expect(screen.getByText(purchasedBread.displayName)).toBeInTheDocument();
  });

  it('mantiene el foco en el siguiente ítem al quitar y en el título cuando la lista queda vacía', async () => {
    let currentItems = [LIST_ITEM_MILK, LIST_ITEM_BREAD];
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, currentItems));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_BREAD.id}` &&
        init.method === 'DELETE'
      ) {
        currentItems = currentItems.filter((item) => item.id !== LIST_ITEM_BREAD.id);
        return new Response(null, { status: 204 });
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'DELETE'
      ) {
        currentItems = currentItems.filter((item) => item.id !== LIST_ITEM_MILK.id);
        return new Response(null, { status: 204 });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    const breadRemove = within(itemRow(LIST_ITEM_BREAD.displayName)).getByRole('button', {
      name: `Quitar “${LIST_ITEM_BREAD.displayName}” de la lista`,
    });
    await user.click(breadRemove);

    await waitFor(() => {
      expect(screen.queryByText(LIST_ITEM_BREAD.displayName)).not.toBeInTheDocument();
    });
    expect(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Quitar “${LIST_ITEM_MILK.displayName}” de la lista`,
      }),
    ).toHaveFocus();

    await user.click(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Quitar “${LIST_ITEM_MILK.displayName}” de la lista`,
      }),
    );

    await waitFor(() => {
      expect(screen.queryByText(LIST_ITEM_MILK.displayName)).not.toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: LIST_1.name })).toHaveFocus();
  });

  it('si falla el marcado conserva estado y posición y muestra el aviso junto al ítem sin reintentar', async () => {
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK, LIST_ITEM_BREAD]));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'PATCH'
      ) {
        return problem({
          status: 500,
          code: 'INTERNAL_ERROR',
          correlationId: 'correlacion-marcar',
        });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    await user.click(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Comprado: “${LIST_ITEM_MILK.displayName}”`,
      }),
    );

    const row = itemRow(LIST_ITEM_MILK.displayName);
    expect(
      await within(row).findByText(
        'Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(
      within(row).getByText('Identificador del error: correlacion-marcar'),
    ).toBeInTheDocument();
    expect(within(row).getByText('Pendiente')).toBeInTheDocument();
    expect(
      within(row).getByRole('button', { name: `Comprado: “${LIST_ITEM_MILK.displayName}”` }),
    ).toHaveAttribute('aria-pressed', 'false');
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent(LIST_ITEM_MILK.displayName);
    expect(rows[1]).toHaveTextContent(LIST_ITEM_BREAD.displayName);
    expect(
      requests(fetchMock, 'PATCH', `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`),
    ).toHaveLength(1);
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(1);
  });

  it('si falla el desmarcado conserva estado y posición y muestra el aviso junto al ítem', async () => {
    const purchasedMilk = { ...LIST_ITEM_MILK, id: 'comprado-1', purchased: true };
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_BREAD, purchasedMilk]));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${purchasedMilk.id}` &&
        init.method === 'PATCH'
      ) {
        return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(purchasedMilk.displayName);
    await user.click(
      within(itemRow(purchasedMilk.displayName)).getByRole('button', {
        name: `Comprado: “${purchasedMilk.displayName}”`,
      }),
    );

    const row = itemRow(purchasedMilk.displayName);
    expect(
      await within(row).findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(within(row).getByText('Comprado')).toBeInTheDocument();
    expect(
      within(row).getByRole('button', { name: `Comprado: “${purchasedMilk.displayName}”` }),
    ).toHaveAttribute('aria-pressed', 'true');
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent(LIST_ITEM_BREAD.displayName);
    expect(rows[1]).toHaveTextContent(purchasedMilk.displayName);
    const patchRequests = requests(
      fetchMock,
      'PATCH',
      `/lists/${LIST_1.id}/items/${purchasedMilk.id}`,
    );
    expect(patchRequests).toHaveLength(1);
    expect(requestBody(patchRequests[0]!)).toEqual({ purchased: false });
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(1);
  });

  it('quita un ítem sin pedir confirmación y lo retira de la lista', async () => {
    let present = true;
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(
          shoppingList(LIST_1, present ? [LIST_ITEM_MILK, LIST_ITEM_BREAD] : [LIST_ITEM_BREAD]),
        );
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'DELETE'
      ) {
        present = false;
        return new Response(null, { status: 204 });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    await user.click(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Quitar “${LIST_ITEM_MILK.displayName}” de la lista`,
      }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(LIST_ITEM_MILK.displayName)).not.toBeInTheDocument();
    });
    expect(screen.getByText(LIST_ITEM_BREAD.displayName)).toBeInTheDocument();
    expect(
      requests(fetchMock, 'DELETE', `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`),
    ).toHaveLength(1);
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(1);
  });

  it('si falla el quitado conserva el ítem y muestra el aviso junto a él', async () => {
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK]));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'DELETE'
      ) {
        return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    await user.click(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Quitar “${LIST_ITEM_MILK.displayName}” de la lista`,
      }),
    );

    expect(
      await within(itemRow(LIST_ITEM_MILK.displayName)).findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(LIST_ITEM_MILK.displayName)).toBeInTheDocument();
    expect(
      requests(fetchMock, 'DELETE', `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`),
    ).toHaveLength(1);
  });

  it('ante LIST_ITEM_NOT_FOUND al marcar muestra el aviso y vuelve a pedir la lista una sola vez', async () => {
    let listCalls = 0;
    let resolveReload: ((response: Response) => void) | undefined;
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        listCalls += 1;
        if (listCalls === 1) {
          return json(shoppingList(LIST_1, [LIST_ITEM_MILK, LIST_ITEM_BREAD]));
        }
        return new Promise<Response>((resolve) => {
          resolveReload = resolve;
        });
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'PATCH'
      ) {
        return problem({ status: 404, code: 'LIST_ITEM_NOT_FOUND' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    await user.click(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Comprado: “${LIST_ITEM_MILK.displayName}”`,
      }),
    );

    expect(await screen.findByText('Este producto ya no está en la lista.')).toBeInTheDocument();
    await waitFor(() => {
      expect(listCalls).toBe(2);
      expect(resolveReload).toBeDefined();
    });
    expect(screen.getByText('Este producto ya no está en la lista.')).toBeInTheDocument();
    expect(screen.getByText('Cargando…')).toBeInTheDocument();

    resolveReload?.(json(shoppingList(LIST_1, [LIST_ITEM_BREAD])));

    await waitFor(() => {
      expect(screen.queryByText(LIST_ITEM_MILK.displayName)).not.toBeInTheDocument();
    });
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(2);
    expect(
      requests(fetchMock, 'PATCH', `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`),
    ).toHaveLength(1);
    expect(screen.getByText('Este producto ya no está en la lista.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByText('Este producto ya no está en la lista.')).not.toBeInTheDocument();
  });

  it.each(['OWNER_MISMATCH', 'ACCESS_DENIED'])(
    'muestra error.forbidden junto al ítem al marcar con %s y conserva la lista',
    async (code) => {
      detailFetch((url, init) => {
        if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
          return json(shoppingList(LIST_1, [LIST_ITEM_MILK]));
        }
        if (
          url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
          init.method === 'PATCH'
        ) {
          return problem({ status: 403, code });
        }
        return undefined;
      });
      const user = userEvent.setup();
      renderDetail();

      await screen.findByText(LIST_ITEM_MILK.displayName);
      await user.click(
        within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
          name: `Comprado: “${LIST_ITEM_MILK.displayName}”`,
        }),
      );

      expect(
        await within(itemRow(LIST_ITEM_MILK.displayName)).findByText(
          'No puedes realizar esta operación porque no tienes permiso.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(LIST_ITEM_MILK.displayName)).toBeInTheDocument();
    },
  );

  it('ante LIST_NOT_FOUND al cargar muestra el aviso y vuelve a Mis listas', async () => {
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return problem({ status: 404, code: 'LIST_NOT_FOUND' });
      }
      return undefined;
    });

    const { router } = renderDetail();

    expect(
      await screen.findByText('No se ha encontrado la lista. Puede que se haya borrado.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/listas');
    expect(await screen.findByRole('heading', { name: 'Mis listas' })).toBeInTheDocument();
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(1);
  });

  it('muestra el aviso de límite de peticiones y el de red al marcar sin reintentar automáticamente', async () => {
    let markCalls = 0;
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK]));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'PATCH'
      ) {
        markCalls += 1;
        if (markCalls === 1) {
          return problem({ status: 429, code: 'RATE_LIMIT_EXCEEDED' });
        }
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    const mark = () =>
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Comprado: “${LIST_ITEM_MILK.displayName}”`,
      });
    await user.click(mark());

    expect(
      await within(itemRow(LIST_ITEM_MILK.displayName)).findByText(
        'Has hecho demasiadas peticiones en poco tiempo. Espera un momento y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(markCalls).toBe(1);
    expect(within(itemRow(LIST_ITEM_MILK.displayName)).getByText('Pendiente')).toBeInTheDocument();

    await user.click(mark());
    expect(
      await within(itemRow(LIST_ITEM_MILK.displayName)).findByText(
        'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
      ),
    ).toBeInTheDocument();
    expect(
      within(itemRow(LIST_ITEM_MILK.displayName)).queryByText(/Identificador del error:/),
    ).not.toBeInTheDocument();
    expect(markCalls).toBe(2);
    expect(
      requests(fetchMock, 'PATCH', `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`),
    ).toHaveLength(2);
  });

  it('ante LIST_ITEM_NOT_FOUND al quitar muestra el aviso y vuelve a pedir la lista una sola vez', async () => {
    let listCalls = 0;
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        listCalls += 1;
        return json(shoppingList(LIST_1, listCalls === 1 ? [LIST_ITEM_MILK] : []));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'DELETE'
      ) {
        return problem({ status: 404, code: 'LIST_ITEM_NOT_FOUND' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    await user.click(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Quitar “${LIST_ITEM_MILK.displayName}” de la lista`,
      }),
    );

    expect(await screen.findByText('Este producto ya no está en la lista.')).toBeInTheDocument();
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
    expect(screen.getByText('Esta lista está vacía')).toBeInTheDocument();
    expect(
      requests(fetchMock, 'DELETE', `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}`),
    ).toHaveLength(1);
  });

  it('muestra listDetail.loadError cuando la carga falla con un error no tipado', async () => {
    vi.mocked(listsApi.getList).mockRejectedValueOnce(new Error('fallo inesperado'));
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK]));
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText('No se ha podido cargar la lista.')).toBeInTheDocument();
    expect(screen.queryByText(/Identificador del error:/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByText(LIST_ITEM_MILK.displayName)).toBeInTheDocument();
  });

  it('muestra error de carga con reintento manual', async () => {
    let calls = 0;
    const fetchMock = detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        calls += 1;
        if (calls === 1) {
          return problem({ status: 503, code: 'SERVICE_UNAVAILABLE' });
        }
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK]));
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    expect(
      await screen.findByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(calls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByText(LIST_ITEM_MILK.displayName)).toBeInTheDocument();
    expect(calls).toBe(2);
    expect(requests(fetchMock, 'GET', `/lists/${LIST_1.id}`)).toHaveLength(2);
  });

  it('al añadir un ítem desde el panel lo coloca al final de los pendientes y mantiene el panel abierto', async () => {
    const purchased = makeListItem(1, {
      id: 'comprado',
      displayName: 'Pan comprado',
      purchased: true,
    });
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_BREAD, purchased]));
      }
      if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
        return json({ ...LIST_ITEM_MILK, addedAt: '2026-01-01T10:03:00Z' }, { status: 201 });
      }
      if (url.pathname === '/base-products' && init.method === 'GET') {
        return baseProductPageResponse([BASE_PRODUCT_MILK]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_BREAD.displayName);
    await user.click(screen.getByRole('button', { name: 'Añadir productos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Añadir productos' });
    expect(
      await within(dialog).findByRole('button', {
        name: `Añadir “${BASE_PRODUCT_MILK.name}” a la lista`,
      }),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', {
        name: `Añadir “${BASE_PRODUCT_MILK.name}” a la lista`,
      }),
    );

    expect(screen.getByRole('dialog', { name: 'Añadir productos' })).toBeInTheDocument();
    await waitFor(() => {
      const detailRows = screen
        .getAllByRole('listitem')
        .filter((row) => within(row).queryByRole('button', { name: /^Quitar/ }) !== null);
      expect(detailRows).toHaveLength(3);
      expect(detailRows[0]).toHaveTextContent(LIST_ITEM_BREAD.displayName);
      expect(detailRows[1]).toHaveTextContent(LIST_ITEM_MILK.displayName);
      expect(detailRows[2]).toHaveTextContent(purchased.displayName);
    });
  });

  it('un 401 al cargar muestra la sesión caducada', async () => {
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });

    renderDetail();

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('un 401 al marcar retira los datos y muestra la sesión caducada', async () => {
    let patchCalls = 0;
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK]));
      }
      if (
        url.pathname === `/lists/${LIST_1.id}/items/${LIST_ITEM_MILK.id}` &&
        init.method === 'PATCH'
      ) {
        patchCalls += 1;
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    await user.click(
      within(itemRow(LIST_ITEM_MILK.displayName)).getByRole('button', {
        name: `Comprado: “${LIST_ITEM_MILK.displayName}”`,
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(LIST_ITEM_MILK.displayName)).not.toBeInTheDocument();
    expect(patchCalls).toBe(1);
  });

  it('un 401 al añadir desde el panel retira los datos y muestra la sesión caducada', async () => {
    let postCalls = 0;
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, []));
      }
      if (url.pathname === '/base-products' && init.method === 'GET') {
        return baseProductPageResponse([BASE_PRODUCT_MILK]);
      }
      if (url.pathname === `/lists/${LIST_1.id}/items` && init.method === 'POST') {
        postCalls += 1;
        return problem({ status: 401, code: 'UNAUTHENTICATED' });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: LIST_1.name });
    await user.click(screen.getByRole('button', { name: 'Añadir productos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Añadir productos' });
    await user.click(
      await within(dialog).findByRole('button', {
        name: `Añadir “${BASE_PRODUCT_MILK.name}” a la lista`,
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Tu sesión ha caducado' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: LIST_1.name })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Añadir productos' })).not.toBeInTheDocument();
    expect(postCalls).toBe(1);
  });

  it('cambia los textos de idioma sin retraducir los ítems ya añadidos', async () => {
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK]));
      }
      return undefined;
    });

    renderDetail();
    await screen.findByText(LIST_ITEM_MILK.displayName);

    await changeLanguage('en');

    expect(await screen.findByRole('link', { name: 'Back to my lists' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: `Purchased: “${LIST_ITEM_MILK.displayName}”`,
      }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText(LIST_ITEM_MILK.displayName)).toBeInTheDocument();
  });

  it('es accesible con ítems y con el panel abierto', async () => {
    detailFetch((url, init) => {
      if (url.pathname === `/lists/${LIST_1.id}` && init.method === 'GET') {
        return json(shoppingList(LIST_1, [LIST_ITEM_MILK, LIST_ITEM_OWN_MILK]));
      }
      if (url.pathname === '/base-products' && init.method === 'GET') {
        return baseProductPageResponse([BASE_PRODUCT_MILK]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    const { container } = renderDetail();

    await screen.findByText(LIST_ITEM_MILK.displayName);
    await expectNoAccessibilityViolations(container);

    await user.click(screen.getByRole('button', { name: 'Añadir productos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Añadir productos' });
    await within(dialog).findByText(BASE_PRODUCT_MILK.name);
    await expectNoAccessibilityViolations(container);
  });
});
