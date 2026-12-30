import { useEffect, useId, useRef } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { describeError } from '../../api/errors';
import { isUnauthenticated } from '../../api/session';
import { CategorySelector } from '../../components/CategorySelector';
import { useSession } from '../../app/session/useSession';
import { useCatalog } from './useCatalog';

export function CatalogPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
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
  const titleRef = useRef<HTMLHeadingElement>(null);
  const loadMoreButtonRef = useRef<HTMLButtonElement>(null);
  const nextPageRetryRef = useRef<HTMLButtonElement>(null);
  const lastItemRef = useRef<HTMLLIElement>(null);
  const loadMoreIntentRef = useRef(false);
  const wasLoadingMoreRef = useRef(false);
  const searchId = useId();
  const searchHintId = useId();

  useEffect(() => {
    if (isUnauthenticated(error)) {
      expireSession();
    }
  }, [error, expireSession]);

  useEffect(() => {
    const wasLoading = wasLoadingMoreRef.current;
    wasLoadingMoreRef.current = loadingMore;
    if (!wasLoading || loadingMore || !loadMoreIntentRef.current) {
      return;
    }
    loadMoreIntentRef.current = false;
    if (error !== null) {
      nextPageRetryRef.current?.focus({ preventScroll: true });
      return;
    }
    if (hasMore) {
      loadMoreButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    lastItemRef.current?.focus({ preventScroll: true });
  }, [loadingMore, hasMore, error]);

  if (isUnauthenticated(error)) {
    return null;
  }

  const errorPresentation = error !== null ? describeError(error, 'filter.loadError') : null;

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitSearch();
  };

  const handleLoadMore = () => {
    if (loadingMore) {
      return;
    }
    loadMoreIntentRef.current = true;
    loadNextPage();
  };

  const handleRetryNextPage = () => {
    loadMoreIntentRef.current = true;
    loadNextPage();
  };

  const handleRetryInitial = () => {
    retry();
    titleRef.current?.focus({ preventScroll: true });
  };

  const initialLoading = loading && products.length === 0;
  const pageError = error !== null && products.length === 0 && !loading;
  const nextPageError = error !== null && products.length > 0 && !loading && !loadingMore;

  return (
    <section className="flex flex-col gap-4">
      <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900">
        {t('catalog.title')}
      </h1>

      <div className="flex flex-col gap-3">
        <form
          role="search"
          onSubmit={handleSearchSubmit}
          noValidate
          className="flex flex-col gap-1"
        >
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
      </div>

      {initialLoading ? (
        <p role="status" aria-live="polite" className="text-slate-700">
          {t('catalog.loading')}
        </p>
      ) : pageError && errorPresentation ? (
        <div role="alert" className="flex flex-col gap-2 text-red-700">
          <p>{t(errorPresentation.messageKey)}</p>
          {errorPresentation.correlationId && (
            <p>{t('error.correlationId', { id: errorPresentation.correlationId })}</p>
          )}
          <button
            type="button"
            onClick={handleRetryInitial}
            className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('common.retry')}
          </button>
        </div>
      ) : products.length === 0 && !loading ? (
        <p role="status" aria-live="polite" className="text-slate-700">
          {t('filter.noResults')}
        </p>
      ) : products.length > 0 ? (
        <>
          <ul
            aria-live="polite"
            aria-relevant="additions"
            aria-busy={loadingMore || undefined}
            className="flex flex-col gap-2"
          >
            {products.map((product, index) => (
              <li
                key={product.id}
                ref={index === products.length - 1 ? lastItemRef : undefined}
                tabIndex={index === products.length - 1 ? -1 : undefined}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-slate-900"
              >
                <span>{product.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    navigate('/productos/mis-productos/nuevo', {
                      state: {
                        baseProduct: product,
                        from: '/productos/catalogo',
                      },
                    })
                  }
                  className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
                >
                  {t('catalog.createFromBase', { nombre: product.name })}
                </button>
              </li>
            ))}
          </ul>
          {nextPageError && errorPresentation && (
            <div role="alert" className="flex flex-col gap-2 text-sm text-red-700">
              <p>{t(errorPresentation.messageKey)}</p>
              {errorPresentation.correlationId && (
                <p>{t('error.correlationId', { id: errorPresentation.correlationId })}</p>
              )}
              <button
                ref={nextPageRetryRef}
                type="button"
                onClick={handleRetryNextPage}
                className="w-fit rounded border border-slate-300 px-3 py-1 text-slate-900"
              >
                {t('common.retry')}
              </button>
            </div>
          )}
          {hasMore && error === null && (
            <button
              ref={loadMoreButtonRef}
              type="button"
              aria-disabled={loadingMore || undefined}
              onClick={handleLoadMore}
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
      ) : null}
    </section>
  );
}
