import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n, { changeLanguage } from '../i18n';
import type { Category } from '../api/types';
import { expectNoAccessibilityViolations } from '../test/a11y';
import {
  CATEGORY_DAIRY,
  CATEGORY_PRODUCE,
  categoryPageResponse,
  makeCategory,
} from '../test/fixtures/catalog';
import {
  internalErrorProblem,
  networkError,
  problem,
  rateLimitProblem,
  serviceUnavailableProblem,
} from '../test/fixtures/http';
import { SESSION_USER, stubFetch } from '../test/fixtures/session';
import { SessionContext, type SessionContextValue } from '../app/session/SessionProvider';
import { CategorySelector } from './CategorySelector';

interface HarnessProps {
  initialValue?: Category | null;
  localOptionLabel?: string;
  disabled?: boolean;
  disabledHint?: string;
  onSelect?: (category: Category | null) => void;
}

function Harness({
  initialValue = null,
  localOptionLabel = 'Todas las categorías',
  disabled = false,
  disabledHint,
  onSelect,
}: HarnessProps) {
  const [value, setValue] = useState<Category | null>(initialValue);
  return (
    <CategorySelector
      value={value}
      onChange={(category) => {
        setValue(category);
        onSelect?.(category);
      }}
      localOptionLabel={localOptionLabel}
      disabled={disabled}
      disabledHint={disabledHint}
    />
  );
}

function renderSelector(props: HarnessProps = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>,
  );
}

const TWENTY_FIVE = Array.from({ length: 25 }, (_, index) => makeCategory(index + 1));

afterEach(async () => {
  vi.unstubAllGlobals();
  await changeLanguage('es');
});

describe('CategorySelector', () => {
  it('abre un diálogo con la opción local y la primera página de 20 categorías', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((url) => {
      const parsed = new URL(url);
      expect(parsed.pathname).toBe('/categories');
      expect(parsed.searchParams.get('page')).toBe('0');
      expect(parsed.searchParams.get('size')).toBe('20');
      return categoryPageResponse(TWENTY_FIVE.slice(0, 20), {
        page: 0,
        size: 20,
        totalElements: 25,
      });
    });

    renderSelector();
    const trigger = screen.getByRole('button', { name: 'Categoría' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(within(dialog).getByRole('radiogroup', { name: 'Categoría' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Todas las categorías' })).toBeChecked();
    expect(await within(dialog).findByRole('radio', { name: 'Categoría 1' })).toBeInTheDocument();
    expect(within(dialog).getAllByRole('radio')).toHaveLength(21);
    expect(within(dialog).getByRole('button', { name: 'Ver más categorías' })).toBeInTheDocument();
  });

  it('muestra el estado de carga con la opción local visible mientras llega la primera página', async () => {
    const user = userEvent.setup();
    let resolveCategories: ((response: Response) => void) | undefined;
    stubFetch(() => {
      return new Promise<Response>((resolve) => {
        resolveCategories = resolve;
      });
    });

    renderSelector();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));

    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    expect(within(dialog).getByText('Cargando categorías…')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Todas las categorías' })).toBeChecked();

    resolveCategories?.(categoryPageResponse([CATEGORY_DAIRY]));

    expect(await within(dialog).findByRole('radio', { name: 'Lácteos' })).toBeInTheDocument();
    expect(within(dialog).queryByText('Cargando categorías…')).not.toBeInTheDocument();
  });

  it('carga más categorías conservando las ya cargadas y mantiene el foco en el botón', async () => {
    const user = userEvent.setup();
    let resolveSecondPage: ((response: Response) => void) | undefined;
    stubFetch((url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      if (page === 0) {
        return categoryPageResponse(TWENTY_FIVE.slice(0, 20), {
          page: 0,
          size: 20,
          totalElements: 45,
        });
      }
      if (page === 1) {
        return new Promise<Response>((resolve) => {
          resolveSecondPage = resolve;
        });
      }
      return categoryPageResponse([], { page, size: 20, totalElements: 45 });
    });

    renderSelector();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await within(dialog).findByRole('radio', { name: 'Categoría 1' });
    const moreButton = within(dialog).getByRole('button', { name: 'Ver más categorías' });

    await user.click(moreButton);

    expect(moreButton).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Cargando categorías…')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Categoría 1' })).toBeEnabled();
    expect(within(dialog).getByRole('radio', { name: 'Categoría 20' })).toBeEnabled();

    resolveSecondPage?.(
      categoryPageResponse(TWENTY_FIVE.slice(20), { page: 1, size: 20, totalElements: 45 }),
    );

    expect(await within(dialog).findByRole('radio', { name: 'Categoría 25' })).toBeInTheDocument();
    expect(within(dialog).queryByText('Cargando categorías…')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Ver más categorías' })).toHaveFocus();
  });

  it('oculta «Ver más categorías» al cargar la última página y no pierde el foco', async () => {
    const user = userEvent.setup();
    stubFetch((url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      if (page === 0) {
        return categoryPageResponse(TWENTY_FIVE.slice(0, 20), {
          page: 0,
          size: 20,
          totalElements: 25,
        });
      }
      return categoryPageResponse(TWENTY_FIVE.slice(20), {
        page: 1,
        size: 20,
        totalElements: 25,
      });
    });

    renderSelector();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await within(dialog).findByRole('radio', { name: 'Categoría 1' });
    await user.click(within(dialog).getByRole('button', { name: 'Ver más categorías' }));

    const lastRadio = await within(dialog).findByRole('radio', { name: 'Categoría 25' });
    expect(
      within(dialog).queryByRole('button', { name: 'Ver más categorías' }),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(lastRadio).toHaveFocus();
    });
  });

  it('selecciona una categoría, cierra el diálogo y devuelve el foco al botón', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    stubFetch((url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      return categoryPageResponse(page === 0 ? [CATEGORY_DAIRY] : []);
    });

    renderSelector({ onSelect });
    const trigger = screen.getByRole('button', { name: 'Categoría' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Lácteos' }));

    expect(onSelect).toHaveBeenCalledWith(CATEGORY_DAIRY);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleName('Categoría: Lácteos');

    await user.click(trigger);
    const reopened = await screen.findByRole('dialog', { name: 'Categoría' });
    expect(within(reopened).getByRole('radio', { name: 'Lácteos' })).toBeChecked();
    await user.click(within(reopened).getByRole('radio', { name: 'Todas las categorías' }));

    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(trigger).toHaveAccessibleName('Categoría');
  });

  it('muestra seleccionada una categoría recibida por identificador y nombre fuera de las páginas cargadas', async () => {
    const user = userEvent.setup();
    stubFetch(() => categoryPageResponse([CATEGORY_DAIRY]));

    renderSelector({ initialValue: CATEGORY_PRODUCE });
    const trigger = screen.getByRole('button', { name: 'Categoría: Frutas y verduras' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });

    expect(within(dialog).getByRole('radio', { name: 'Frutas y verduras' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Lácteos' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Todas las categorías' })).not.toBeChecked();

    await user.click(within(dialog).getByRole('radio', { name: 'Lácteos' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleName('Categoría: Lácteos');
  });

  it('usa la etiqueta configurable de la opción local', async () => {
    const user = userEvent.setup();
    stubFetch(() => categoryPageResponse([CATEGORY_DAIRY]));

    renderSelector({ localOptionLabel: 'Sin categoría' });
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });

    expect(within(dialog).getByRole('radio', { name: 'Sin categoría' })).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('radio', { name: 'Todas las categorías' }),
    ).not.toBeInTheDocument();
  });

  it('muestra el error de la primera página por código con reintento manual y sin reintento automático', async () => {
    const user = userEvent.setup();
    let calls = 0;
    let resolveRetry: ((response: Response) => void) | undefined;
    stubFetch(() => {
      calls += 1;
      if (calls === 1) {
        return serviceUnavailableProblem();
      }
      return new Promise<Response>((resolve) => {
        resolveRetry = resolve;
      });
    });

    renderSelector();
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
    expect(calls).toBe(1);
    const retry = within(dialog).getByRole('button', { name: 'Volver a intentar' });
    expect(retry).not.toHaveFocus();
    expect(within(dialog).getByRole('radio', { name: 'Todas las categorías' })).toHaveFocus();
    await user.click(retry);
    expect(calls).toBe(2);
    const localOption = within(dialog).getByRole('radio', { name: 'Todas las categorías' });
    expect(localOption).toHaveFocus();

    resolveRetry?.(categoryPageResponse([CATEGORY_DAIRY]));

    expect(await within(dialog).findByRole('radio', { name: 'Lácteos' })).toBeInTheDocument();
    expect(
      within(dialog).queryByText(
        'El servicio no está disponible ahora mismo. Vuelve a intentarlo más tarde.',
      ),
    ).not.toBeInTheDocument();
  });

  it('muestra el error de una página siguiente con correlación, conserva las categorías y deja una sola acción', async () => {
    const user = userEvent.setup();
    let pageOneCalls = 0;
    stubFetch((url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      if (page === 0) {
        return categoryPageResponse([CATEGORY_DAIRY], { totalElements: 21 });
      }
      if (page === 1) {
        pageOneCalls += 1;
        if (pageOneCalls === 1) {
          return internalErrorProblem('correlacion-categorias');
        }
        return categoryPageResponse([makeCategory(2)], { page: 1, totalElements: 21 });
      }
      return categoryPageResponse([]);
    });

    renderSelector();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await within(dialog).findByRole('radio', { name: 'Lácteos' });
    await user.click(within(dialog).getByRole('button', { name: 'Ver más categorías' }));

    expect(
      await within(dialog).findByText(
        'Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Identificador del error: correlacion-categorias'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Lácteos' })).toBeEnabled();
    expect(
      within(dialog).queryByRole('button', { name: 'Ver más categorías' }),
    ).not.toBeInTheDocument();
    expect(pageOneCalls).toBe(1);
    const retry = within(dialog).getByRole('button', { name: 'Volver a intentar' });
    await waitFor(() => {
      expect(retry).toHaveFocus();
    });

    await user.click(retry);

    expect(await within(dialog).findByRole('radio', { name: 'Categoría 2' })).toBeInTheDocument();
    expect(
      within(dialog).queryByText('Ha ocurrido un error inesperado. Vuelve a intentarlo más tarde.'),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByText('Identificador del error: correlacion-categorias'),
    ).not.toBeInTheDocument();
    expect(pageOneCalls).toBe(2);
  });

  it.each([
    [
      'límite de peticiones',
      () => rateLimitProblem(),
      'Has hecho demasiadas peticiones en poco tiempo. Espera un momento y vuelve a intentarlo.',
    ],
    [
      'error de red',
      () => networkError(),
      'No se ha podido contactar con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
    ],
  ])('muestra el aviso de %s al cargar categorías', async (_name, makeResponse, expectedText) => {
    const user = userEvent.setup();
    stubFetch(() => makeResponse());

    renderSelector();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });

    expect(await within(dialog).findByText(expectedText)).toBeInTheDocument();
    expect(
      within(dialog).queryByText('No se han podido cargar más categorías.'),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Identificador del error:/)).not.toBeInTheDocument();
  });

  it('un 401 al cargar categorías avisa de la sesión caducada', async () => {
    const user = userEvent.setup();
    const expireSession = vi.fn();
    const sessionValue: SessionContextValue = {
      status: 'authenticated',
      user: SESSION_USER,
      logoutError: false,
      logoutPending: false,
      allowReturnTo: true,
      retrySessionCheck: vi.fn(),
      logout: vi.fn(async () => undefined),
      expireSession,
    };
    stubFetch(() => problem({ status: 401, code: 'UNAUTHENTICATED' }));

    render(
      <I18nextProvider i18n={i18n}>
        <SessionContext.Provider value={sessionValue}>
          <Harness />
        </SessionContext.Provider>
      </I18nextProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Categoría' }));

    await waitFor(() => {
      expect(expireSession).toHaveBeenCalledTimes(1);
    });
  });

  it('permite seleccionar una categoría ya cargada mientras se carga la página siguiente', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    stubFetch((url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      if (page === 0) {
        return categoryPageResponse(TWENTY_FIVE.slice(0, 20), {
          page: 0,
          size: 20,
          totalElements: 45,
        });
      }
      return new Promise<Response>(() => {});
    });

    renderSelector({ onSelect });
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    const firstCategory = await within(dialog).findByRole('radio', { name: 'Categoría 1' });
    await user.click(within(dialog).getByRole('button', { name: 'Ver más categorías' }));
    expect(within(dialog).getByText('Cargando categorías…')).toBeInTheDocument();

    await user.click(firstCategory);

    expect(onSelect).toHaveBeenCalledWith(TWENTY_FIVE[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Categoría: Categoría 1' })).toBeInTheDocument();
  });

  it('deshabilitado sigue recibiendo foco y muestra su ayuda sin abrir el diálogo', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(() => categoryPageResponse([]));

    renderSelector({
      disabled: true,
      disabledHint: 'Borra la búsqueda para filtrar por categoría',
    });
    const trigger = screen.getByRole('button', { name: 'Categoría' });

    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).toHaveAccessibleDescription('Borra la búsqueda para filtrar por categoría');
    expect(screen.getByText('Borra la búsqueda para filtrar por categoría')).toBeInTheDocument();

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('atrapa el foco en el diálogo, cierra con Escape y es accesible', async () => {
    const user = userEvent.setup();
    stubFetch(() => categoryPageResponse([CATEGORY_DAIRY]));
    const { container } = renderSelector();
    const trigger = screen.getByRole('button', { name: 'Categoría' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    await within(dialog).findByRole('radio', { name: 'Lácteos' });
    expect(within(dialog).getByRole('radio', { name: 'Todas las categorías' })).toHaveFocus();
    await expectNoAccessibilityViolations(container);

    const lastRadio = within(dialog).getByRole('radio', { name: 'Lácteos' });
    lastRadio.focus();
    await user.tab();
    expect(within(dialog).getByRole('radio', { name: 'Todas las categorías' })).toHaveFocus();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('vuelve a pedir las categorías al cambiar el idioma con el diálogo abierto', async () => {
    const user = userEvent.setup();
    const languages: Array<string | null> = [];
    stubFetch((url, init) => {
      const parsed = new URL(url);
      languages.push(parsed ? new Headers(init?.headers).get('Accept-Language') : null);
      const language = new Headers(init?.headers).get('Accept-Language');
      return categoryPageResponse([
        { ...CATEGORY_DAIRY, name: language === 'en' ? 'Dairy' : 'Lácteos' },
      ]);
    });

    renderSelector();
    await user.click(screen.getByRole('button', { name: 'Categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Categoría' });
    expect(await within(dialog).findByRole('radio', { name: 'Lácteos' })).toBeInTheDocument();

    await changeLanguage('en');

    expect(await within(dialog).findByRole('radio', { name: 'Dairy' })).toBeInTheDocument();
    expect(languages).toContain('en');
  });
});
