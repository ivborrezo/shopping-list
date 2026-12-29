import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError, describeError, type ErrorPresentation } from '../../api/errors';
import { isUnauthenticated } from '../../api/session';
import type { UserProduct } from '../../api/types';
import { useSession } from '../../app/session/useSession';
import { CategorySelector } from '../../components/CategorySelector';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useOwnProductsContext } from './OwnProductsLayout';
import { readOwnProductsRouteState } from './useOwnProducts';

export function OwnProductsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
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
    deleteProduct,
    removeProductFromList,
  } = useOwnProductsContext();
  const [deletingProduct, setDeletingProduct] = useState<UserProduct | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<ErrorPresentation | null>(null);
  const [dismissedNoticeKey, setDismissedNoticeKey] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const loadMoreButtonRef = useRef<HTMLButtonElement>(null);
  const nextPageRetryRef = useRef<HTMLButtonElement>(null);
  const lastItemRef = useRef<HTMLLIElement>(null);
  const loadMoreIntentRef = useRef(false);
  const wasLoadingMoreRef = useRef(false);
  const routeState = readOwnProductsRouteState(location.state);
  const createdProduct = routeState.createdProduct ?? null;
  const notice = dismissedNoticeKey === location.key ? null : (routeState.notice ?? null);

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

  const errorPresentation = error !== null ? describeError(error, 'ownProducts.loadError') : null;
  const initialLoading = loading && products.length === 0;
  const initialError = error !== null && products.length === 0 && !loading;
  const nextPageError = error !== null && products.length > 0 && !loading && !loadingMore;

  const openDeleteDialog = (product: UserProduct) => {
    setDeleteError(null);
    setDeletingProduct(product);
  };

  const closeDeleteDialog = () => {
    setDeletingProduct(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deletingProduct || deletePending) {
      return;
    }
    setDeletePending(true);
    setDeleteError(null);
    try {
      await deleteProduct(deletingProduct.id);
      setDeletingProduct(null);
    } catch (operationError) {
      if (isUnauthenticated(operationError)) {
        expireSession();
        return;
      }
      if (operationError instanceof ApiError && operationError.code === 'USER_PRODUCT_NOT_FOUND') {
        removeProductFromList(deletingProduct.id);
      }
      setDeleteError(describeError(operationError, 'ownProducts.deleteError'));
    } finally {
      setDeletePending(false);
    }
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
    reload();
    titleRef.current?.focus({ preventScroll: true });
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900">
          {t('ownProducts.title')}
        </h1>
        <button
          type="button"
          onClick={() =>
            navigate('/productos/mis-productos/nuevo', { state: { ownListVisited: true } })
          }
          className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white"
        >
          {t('ownProducts.new')}
        </button>
      </div>

      <CategorySelector
        value={category}
        onChange={selectCategory}
        localOptionLabel={t('filter.categoryAll')}
      />

      {createdProduct && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center gap-2 rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-slate-900"
        >
          <p>{t('ownProducts.created', { nombre: createdProduct.name })}</p>
          <Link
            to={`/productos/mis-productos/${encodeURIComponent(createdProduct.id)}`}
            state={{ ownListVisited: true }}
            className="font-medium underline"
          >
            {t('ownProducts.created.open')}
          </Link>
        </div>
      )}

      {notice && (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          <p>{t(notice.messageKey)}</p>
          <button
            type="button"
            onClick={() => setDismissedNoticeKey(location.key)}
            className="rounded border border-slate-300 px-2 py-1 text-slate-900"
          >
            {t('common.dismissNotice')}
          </button>
        </div>
      )}

      {initialLoading ? (
        <p role="status" aria-live="polite" className="text-slate-700">
          {t('ownProducts.loading')}
        </p>
      ) : initialError && errorPresentation ? (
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
          {category !== null ? t('ownProducts.empty.filtered') : t('ownProducts.empty.title')}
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
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2"
              >
                <div className="flex flex-col">
                  <span className="text-slate-900">{product.name}</span>
                  <span className="text-sm text-slate-600">{t(`unit.${product.defaultUnit}`)}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/productos/mis-productos/${encodeURIComponent(product.id)}`, {
                        state: { ownListVisited: true },
                      })
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
                  >
                    {t('ownProducts.edit', { nombre: product.name })}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDeleteDialog(product)}
                    className="rounded border border-red-300 px-2 py-1 text-sm text-red-700"
                  >
                    {t('ownProducts.delete', { nombre: product.name })}
                  </button>
                </div>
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

      <ConfirmDialog
        open={deletingProduct !== null}
        title={
          deletingProduct
            ? t('ownProducts.deleteDialog.title', { nombre: deletingProduct.name })
            : ''
        }
        body={t('ownProducts.deleteDialog.body')}
        confirmLabel={t('ownProducts.deleteDialog.confirm')}
        cancelLabel={t('ownProducts.deleteDialog.keep')}
        pending={deletePending}
        errorMessage={deleteError ? t(deleteError.messageKey) : null}
        errorDetail={
          deleteError?.correlationId
            ? t('error.correlationId', { id: deleteError.correlationId })
            : null
        }
        fallbackFocusRef={titleRef}
        onConfirm={confirmDelete}
        onCancel={closeDeleteDialog}
      />
    </section>
  );
}
