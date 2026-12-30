import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, describeError, type ErrorPresentation } from '../../api/errors';
import { addListItem } from '../../api/lists';
import { isUnauthenticated } from '../../api/session';
import type { ListItem, ProductType } from '../../api/types';
import { useSession } from '../../app/session/useSession';
import { CategorySelector } from '../../components/CategorySelector';
import { useCatalog } from '../catalog/useCatalog';
import { useOwnProducts } from '../own-products/useOwnProducts';

export interface AddToListPanelProps {
  listId: string;
  onItemAdded: (item: ListItem) => void;
  onListNotFound?: () => void;
}

type PanelView = 'catalog' | 'own';

interface AddProductState {
  pending: ReadonlySet<string>;
  errors: Readonly<Record<string, ErrorPresentation>>;
}

function productKey(productType: ProductType, productId: string): string {
  return `${productType}:${productId}`;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  );
}

function ErrorNotice({ error, onDismiss }: { error: ErrorPresentation; onDismiss: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-2 text-sm text-red-700"
    >
      <div>
        <p>{t(error.messageKey)}</p>
        {error.correlationId && (
          <p className="mt-1">{t('error.correlationId', { id: error.correlationId })}</p>
        )}
      </div>
      <button
        type="button"
        title={t('common.dismissNotice')}
        onClick={onDismiss}
        className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-900"
      >
        {t('common.dismissNotice')}
      </button>
    </div>
  );
}

interface AddProductButtonProps {
  productId: string;
  productType: ProductType;
  productName: string;
  pending: boolean;
  error: ErrorPresentation | undefined;
  onAdd: (productId: string, productType: ProductType) => void;
  onDismissError: (productId: string, productType: ProductType) => void;
}

function AddProductButton({
  productId,
  productType,
  productName,
  pending,
  error,
  onAdd,
  onDismissError,
}: AddProductButtonProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
        onClick={() => {
          if (!pending) {
            onAdd(productId, productType);
          }
        }}
        className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
      >
        {t('listDetail.add.action', { nombre: productName })}
      </button>
      {error && (
        <ErrorNotice error={error} onDismiss={() => onDismissError(productId, productType)} />
      )}
    </div>
  );
}

interface PanelResultsViewProps {
  loading: boolean;
  loadingMore: boolean;
  error: unknown;
  hasMore: boolean;
  hasResults: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
  children: ReactNode;
  lastItemRef: RefObject<HTMLLIElement | null>;
}

function PanelResultsState({
  loading,
  loadingMore,
  error,
  hasMore,
  hasResults,
  onRetry,
  onLoadMore,
  children,
  lastItemRef,
}: PanelResultsViewProps) {
  const { t } = useTranslation();
  const loadMoreRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const loadMoreIntentRef = useRef(false);
  const wasLoadingMoreRef = useRef(false);

  useEffect(() => {
    const wasLoading = wasLoadingMoreRef.current;
    wasLoadingMoreRef.current = loadingMore;
    if (!wasLoading || loadingMore || !loadMoreIntentRef.current) {
      return;
    }
    loadMoreIntentRef.current = false;
    if (error !== null) {
      retryRef.current?.focus({ preventScroll: true });
      return;
    }
    if (hasMore) {
      loadMoreRef.current?.focus({ preventScroll: true });
      return;
    }
    lastItemRef.current?.focus({ preventScroll: true });
  }, [loadingMore, hasMore, error, lastItemRef]);

  if (loading) {
    return (
      <p role="status" aria-live="polite" className="text-slate-700">
        {t('common.loading')}
      </p>
    );
  }

  const errorPresentation = error !== null ? describeError(error, 'filter.loadError') : null;
  if (errorPresentation && !hasResults) {
    return (
      <div role="alert" className="flex flex-col gap-2 text-sm text-red-700">
        <p>{t(errorPresentation.messageKey)}</p>
        {errorPresentation.correlationId && (
          <p>{t('error.correlationId', { id: errorPresentation.correlationId })}</p>
        )}
        <button
          ref={retryRef}
          type="button"
          onClick={() => {
            loadMoreIntentRef.current = true;
            onRetry();
          }}
          className="w-fit rounded border border-slate-300 px-3 py-1 text-slate-900"
        >
          {t('common.retry')}
        </button>
      </div>
    );
  }

  if (!hasResults) {
    return (
      <p role="status" aria-live="polite" className="text-slate-700">
        {t('filter.noResults')}
      </p>
    );
  }

  return (
    <>
      {children}
      {errorPresentation && !loadingMore && (
        <div role="alert" className="flex flex-col gap-2 text-sm text-red-700">
          <p>{t(errorPresentation.messageKey)}</p>
          {errorPresentation.correlationId && (
            <p>{t('error.correlationId', { id: errorPresentation.correlationId })}</p>
          )}
          <button
            ref={retryRef}
            type="button"
            onClick={() => {
              loadMoreIntentRef.current = true;
              onRetry();
            }}
            className="w-fit rounded border border-slate-300 px-3 py-1 text-slate-900"
          >
            {t('common.retry')}
          </button>
        </div>
      )}
      {hasMore && error === null && (
        <button
          ref={loadMoreRef}
          type="button"
          aria-disabled={loadingMore || undefined}
          onClick={() => {
            if (loadingMore) {
              return;
            }
            loadMoreIntentRef.current = true;
            onLoadMore();
          }}
          className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
        >
          {t('filter.loadMore')}
        </button>
      )}
      {loadingMore && (
        <p role="status" aria-live="polite" className="text-slate-700">
          {t('common.loading')}
        </p>
      )}
    </>
  );
}

interface ProductListProps {
  products: Array<{ id: string; name: string }>;
  productType: ProductType;
  state: AddProductState;
  onAdd: (productId: string, productType: ProductType) => void;
  onDismissError: (productId: string, productType: ProductType) => void;
  lastItemRef: RefObject<HTMLLIElement | null>;
}

function ProductResultsList({
  products,
  productType,
  state,
  onAdd,
  onDismissError,
  lastItemRef,
}: ProductListProps) {
  return (
    <ul
      aria-live="polite"
      aria-relevant="additions"
      className="flex max-h-72 flex-col gap-2 overflow-y-auto"
    >
      {products.map((product, index) => {
        const key = productKey(productType, product.id);
        return (
          <li
            key={product.id}
            ref={index === products.length - 1 ? lastItemRef : undefined}
            tabIndex={index === products.length - 1 ? -1 : undefined}
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-slate-900"
          >
            <span>{product.name}</span>
            <AddProductButton
              productId={product.id}
              productType={productType}
              productName={product.name}
              pending={state.pending.has(key)}
              error={state.errors[key]}
              onAdd={onAdd}
              onDismissError={onDismissError}
            />
          </li>
        );
      })}
    </ul>
  );
}

interface CatalogPanelViewProps {
  addState: AddProductState;
  onAdd: (productId: string, productType: ProductType) => void;
  onDismissError: (productId: string, productType: ProductType) => void;
}

function CatalogPanelView({ addState, onAdd, onDismissError }: CatalogPanelViewProps) {
  const { t } = useTranslation();
  const { expireSession } = useSession();
  const {
    searchInput,
    setSearchInput,
    category,
    selectCategory,
    searchDisabled,
    categoryDisabled,
    submitSearch,
    clearSearch,
    retry,
    products,
    loading,
    loadingMore,
    hasMore,
    error,
    loadNextPage,
  } = useCatalog();
  const searchId = useId();
  const searchHintId = useId();
  const lastItemRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (isUnauthenticated(error)) {
      expireSession();
    }
  }, [error, expireSession]);

  if (isUnauthenticated(error)) {
    return null;
  }

  const initialLoading = loading && products.length === 0;

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitSearch();
  };

  return (
    <div className="flex flex-col gap-3">
      <form role="search" onSubmit={handleSearchSubmit} noValidate className="flex flex-col gap-1">
        <label htmlFor={searchId} className="text-sm font-medium text-slate-700">
          {t('filter.searchLabel')}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={searchId}
            type="search"
            value={searchInput}
            placeholder={t('filter.searchPlaceholder')}
            readOnly={searchDisabled}
            aria-disabled={searchDisabled || undefined}
            aria-describedby={searchDisabled ? searchHintId : undefined}
            onChange={(event) => {
              if (!searchDisabled) {
                setSearchInput(event.target.value);
              }
            }}
            className="rounded border border-slate-300 px-2 py-1 text-slate-900"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white"
          >
            {t('filter.searchSubmit')}
          </button>
          <button
            type="button"
            onClick={clearSearch}
            className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('filter.searchClear')}
          </button>
        </div>
        {searchDisabled && (
          <p id={searchHintId} className="text-sm text-slate-600">
            {t('filter.searchDisabledHint')}
          </p>
        )}
      </form>

      <CategorySelector
        value={category}
        onChange={selectCategory}
        localOptionLabel={t('filter.categoryAll')}
        disabled={categoryDisabled}
        disabledHint={categoryDisabled ? t('filter.categoryDisabledHint') : undefined}
      />

      <PanelResultsState
        loading={initialLoading}
        loadingMore={loadingMore}
        error={error}
        hasMore={hasMore}
        hasResults={products.length > 0}
        onRetry={retry}
        onLoadMore={loadNextPage}
        lastItemRef={lastItemRef}
      >
        <ProductResultsList
          products={products}
          productType="BASE"
          state={addState}
          onAdd={onAdd}
          onDismissError={onDismissError}
          lastItemRef={lastItemRef}
        />
      </PanelResultsState>
    </div>
  );
}

interface OwnProductsPanelViewProps {
  addState: AddProductState;
  onAdd: (productId: string, productType: ProductType) => void;
  onDismissError: (productId: string, productType: ProductType) => void;
}

function OwnProductsPanelView({ addState, onAdd, onDismissError }: OwnProductsPanelViewProps) {
  const { t } = useTranslation();
  const { expireSession } = useSession();
  const {
    category,
    selectCategory,
    products,
    loading,
    loadingMore,
    hasMore,
    error,
    reload,
    loadNextPage,
  } = useOwnProducts();
  const lastItemRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (isUnauthenticated(error)) {
      expireSession();
    }
  }, [error, expireSession]);

  if (isUnauthenticated(error)) {
    return null;
  }

  const initialLoading = loading && products.length === 0;
  const retry = () => {
    if (products.length === 0) {
      reload();
      return;
    }
    loadNextPage();
  };

  return (
    <div className="flex flex-col gap-3">
      <CategorySelector
        value={category}
        onChange={selectCategory}
        localOptionLabel={t('filter.categoryAll')}
      />
      <PanelResultsState
        loading={initialLoading}
        loadingMore={loadingMore}
        error={error}
        hasMore={hasMore}
        hasResults={products.length > 0}
        onRetry={retry}
        onLoadMore={loadNextPage}
        lastItemRef={lastItemRef}
      >
        <ProductResultsList
          products={products}
          productType="USER"
          state={addState}
          onAdd={onAdd}
          onDismissError={onDismissError}
          lastItemRef={lastItemRef}
        />
      </PanelResultsState>
    </div>
  );
}

interface AddToListDialogProps {
  listId: string;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onItemAdded: (item: ListItem) => void;
  onListNotFound?: () => void;
}

function AddToListDialog({
  listId,
  onClose,
  triggerRef,
  onItemAdded,
  onListNotFound,
}: AddToListDialogProps) {
  const { t } = useTranslation();
  const { expireSession } = useSession();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const catalogTabRef = useRef<HTMLButtonElement>(null);
  const ownTabRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const catalogTabId = useId();
  const ownTabId = useId();
  const catalogPanelId = useId();
  const ownPanelId = useId();
  const [activeView, setActiveView] = useState<PanelView>('catalog');
  const [addState, setAddState] = useState<AddProductState>({
    pending: new Set(),
    errors: {},
  });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const trigger = triggerRef.current;
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (typeof dialog.showModal === 'function') {
      try {
        if (!dialog.open) {
          dialog.showModal();
        }
      } catch {
        dialog.setAttribute('open', '');
      }
    } else {
      dialog.setAttribute('open', '');
    }
    closeButtonRef.current?.focus();
    return () => {
      mountedRef.current = false;
      if (trigger?.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [triggerRef]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const targetDialog = event.target instanceof Element ? event.target.closest('dialog') : null;
    if (targetDialog !== null && targetDialog !== dialogRef.current) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    const focusable = getFocusableElements(dialog);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const selectView = (view: PanelView) => {
    setActiveView(view);
  };

  const handleViewKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    if (activeView === 'catalog') {
      setActiveView('own');
      ownTabRef.current?.focus();
    } else {
      setActiveView('catalog');
      catalogTabRef.current?.focus();
    }
  };

  const handleAdd = useCallback(
    async (productId: string, productType: ProductType) => {
      const key = productKey(productType, productId);
      setAddState((current) => {
        if (current.pending.has(key)) {
          return current;
        }
        const pending = new Set(current.pending);
        pending.add(key);
        const errors = { ...current.errors };
        delete errors[key];
        return { pending, errors };
      });
      try {
        const item = await addListItem(listId, productId, productType);
        if (!mountedRef.current) {
          return;
        }
        onItemAdded(item);
        setAddState((current) => {
          const pending = new Set(current.pending);
          pending.delete(key);
          return { ...current, pending };
        });
      } catch (error) {
        if (!mountedRef.current) {
          return;
        }
        if (isUnauthenticated(error)) {
          expireSession();
          return;
        }
        if (error instanceof ApiError && error.code === 'LIST_NOT_FOUND') {
          setAddState((current) => {
            const pending = new Set(current.pending);
            pending.delete(key);
            return {
              pending,
              errors: {
                ...current.errors,
                [key]: { messageKey: 'error.listNotFound', correlationId: null },
              },
            };
          });
          onListNotFound?.();
          return;
        }
        const presentation = describeError(error, 'error.generic');
        setAddState((current) => {
          const pending = new Set(current.pending);
          pending.delete(key);
          return {
            pending,
            errors: { ...current.errors, [key]: presentation },
          };
        });
      }
    },
    [expireSession, listId, onItemAdded, onListNotFound],
  );

  const dismissError = useCallback((productId: string, productType: ProductType) => {
    const key = productKey(productType, productId);
    setAddState((current) => {
      const errors = { ...current.errors };
      delete errors[key];
      return { ...current, errors };
    });
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={handleKeyDown}
      className="m-auto w-full max-w-lg rounded-lg border border-slate-200 bg-white p-4 shadow-xl"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg font-semibold text-slate-900">
            {t('listDetail.add.open')}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
          >
            {t('listDetail.add.close')}
          </button>
        </div>

        <div role="tablist" aria-label={t('listDetail.add.open')} className="flex gap-2">
          <button
            ref={catalogTabRef}
            id={catalogTabId}
            type="button"
            role="tab"
            aria-selected={activeView === 'catalog'}
            aria-controls={catalogPanelId}
            tabIndex={activeView === 'catalog' ? 0 : -1}
            onClick={() => selectView('catalog')}
            onKeyDown={handleViewKeyDown}
            className={
              activeView === 'catalog'
                ? 'rounded border border-slate-300 px-2 py-1 text-sm font-medium text-slate-900'
                : 'rounded border border-transparent px-2 py-1 text-sm text-slate-700'
            }
          >
            {t('shell.products.catalog')}
          </button>
          <button
            ref={ownTabRef}
            id={ownTabId}
            type="button"
            role="tab"
            aria-selected={activeView === 'own'}
            aria-controls={ownPanelId}
            tabIndex={activeView === 'own' ? 0 : -1}
            onClick={() => selectView('own')}
            onKeyDown={handleViewKeyDown}
            className={
              activeView === 'own'
                ? 'rounded border border-slate-300 px-2 py-1 text-sm font-medium text-slate-900'
                : 'rounded border border-transparent px-2 py-1 text-sm text-slate-700'
            }
          >
            {t('shell.products.own')}
          </button>
        </div>

        {activeView === 'catalog' ? (
          <div
            id={catalogPanelId}
            role="tabpanel"
            aria-labelledby={catalogTabId}
            className="flex flex-col gap-3"
          >
            <CatalogPanelView
              addState={addState}
              onAdd={(productId, productType) => {
                void handleAdd(productId, productType);
              }}
              onDismissError={dismissError}
            />
          </div>
        ) : (
          <div
            id={ownPanelId}
            role="tabpanel"
            aria-labelledby={ownTabId}
            className="flex flex-col gap-3"
          >
            <OwnProductsPanelView
              addState={addState}
              onAdd={(productId, productType) => {
                void handleAdd(productId, productType);
              }}
              onDismissError={dismissError}
            />
          </div>
        )}
      </div>
    </dialog>
  );
}

export function AddToListPanel({ listId, onItemAdded, onListNotFound }: AddToListPanelProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="w-fit rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white"
      >
        {t('listDetail.add.open')}
      </button>
      {open && (
        <AddToListDialog
          listId={listId}
          onClose={() => setOpen(false)}
          triggerRef={triggerRef}
          onItemAdded={onItemAdded}
          onListNotFound={onListNotFound}
        />
      )}
    </>
  );
}
