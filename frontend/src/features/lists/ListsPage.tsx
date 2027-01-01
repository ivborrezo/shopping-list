import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { ApiError } from '../../api/errors';
import { isUnauthenticated } from '../../api/session';
import type { ShoppingListSummary } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useSession } from '../../app/session/useSession';
import { useLayout } from '../../app/layout/LayoutProvider';
import { ListNameForm } from './ListNameForm';
import { describeListError, useLists, type ListErrorPresentation } from './useLists';

type FormState = { kind: 'create' } | { kind: 'rename'; list: ShoppingListSummary } | null;

interface ListRouteNotice {
  messageKey: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readRouteNotice(state: unknown): ListRouteNotice | null {
  if (!isRecord(state) || !isRecord(state.listNotice)) {
    return null;
  }
  const messageKey = state.listNotice.messageKey;
  return typeof messageKey === 'string' ? { messageKey } : null;
}

export function ListsPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const { expireSession } = useSession();
  const { isDesktop, setFocusedSection } = useLayout();
  const {
    lists,
    loading,
    loadingMore,
    error,
    hasMore,
    loadNextPage,
    reload,
    createList,
    renameList,
    deleteList,
  } = useLists();
  const [formState, setFormState] = useState<FormState>(null);
  const [deletingList, setDeletingList] = useState<ShoppingListSummary | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<ListErrorPresentation | null>(null);
  const [dismissedNoticeKey, setDismissedNoticeKey] = useState<string | null>(null);
  const routeNotice = readRouteNotice(location.state);
  const notice = dismissedNoticeKey === location.key ? null : routeNotice;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formOpenerRef = useRef<HTMLElement | null>(null);
  const formCloseIntentRef = useRef<'cancel' | 'success' | null>(null);
  const previousFormStateRef = useRef<FormState>(null);
  const deleteSucceededRef = useRef(false);
  const previousDeletingListRef = useRef<ShoppingListSummary | null>(null);
  const loadMoreIntentRef = useRef(false);
  const listEndRef = useRef<HTMLLIElement>(null);

  const focusTitle = useCallback(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  const focusOrTitle = useCallback(
    (target: HTMLElement | null) => {
      if (target?.isConnected) {
        target.focus({ preventScroll: true });
        return;
      }
      focusTitle();
    },
    [focusTitle],
  );

  useEffect(() => {
    if (isUnauthenticated(error)) {
      expireSession();
    }
  }, [error, expireSession]);

  useEffect(() => {
    if (!isDesktop) {
      return;
    }
    setFocusedSection(formState !== null ? 'lists' : null);
  }, [isDesktop, formState, setFocusedSection]);

  useEffect(() => {
    return () => setFocusedSection(null);
  }, [setFocusedSection]);

  useEffect(() => {
    const wasOpen = previousFormStateRef.current !== null;
    const isOpen = formState !== null;
    previousFormStateRef.current = formState;
    if (wasOpen && !isOpen) {
      const intent = formCloseIntentRef.current;
      formCloseIntentRef.current = null;
      if (intent === 'cancel') {
        focusOrTitle(formOpenerRef.current);
      } else if (intent === 'success') {
        focusTitle();
      }
    }
  }, [formState, focusOrTitle, focusTitle]);

  useEffect(() => {
    const wasOpen = previousDeletingListRef.current !== null;
    const isOpen = deletingList !== null;
    previousDeletingListRef.current = deletingList;
    if (wasOpen && !isOpen && deleteSucceededRef.current) {
      deleteSucceededRef.current = false;
      focusTitle();
    }
  }, [deletingList, focusTitle]);

  useEffect(() => {
    if (!loadMoreIntentRef.current || loadingMore) {
      return;
    }
    loadMoreIntentRef.current = false;
    if (!hasMore) {
      listEndRef.current?.focus();
    }
  }, [loadingMore, hasMore]);

  if (isUnauthenticated(error)) {
    return null;
  }

  const handleOperationFailure = (operationError: unknown) => {
    if (isUnauthenticated(operationError)) {
      expireSession();
      return;
    }
    if (operationError instanceof ApiError && operationError.code === 'LIST_NOT_FOUND') {
      reload();
    }
  };

  const openForm = (opener: HTMLElement, nextFormState: FormState) => {
    formOpenerRef.current = opener;
    setFormState(nextFormState);
  };

  const closeForm = () => {
    formCloseIntentRef.current = 'cancel';
    setFormState(null);
  };

  const submitCreate = async (name: string) => {
    try {
      await createList(name);
      formCloseIntentRef.current = 'success';
      setFormState(null);
    } catch (operationError) {
      handleOperationFailure(operationError);
      throw operationError;
    }
  };

  const submitRename = async (id: string, name: string) => {
    try {
      await renameList(id, name);
      formCloseIntentRef.current = 'success';
      setFormState(null);
    } catch (operationError) {
      handleOperationFailure(operationError);
      throw operationError;
    }
  };

  const openDeleteDialog = (list: ShoppingListSummary) => {
    deleteSucceededRef.current = false;
    setDeleteError(null);
    setDeletingList(list);
  };

  const closeDeleteDialog = () => {
    deleteSucceededRef.current = false;
    setDeletingList(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deletingList || deletePending) {
      return;
    }
    setDeletePending(true);
    setDeleteError(null);
    try {
      await deleteList(deletingList.id);
      deleteSucceededRef.current = true;
      setDeletingList(null);
    } catch (operationError) {
      if (isUnauthenticated(operationError)) {
        expireSession();
        return;
      }
      if (operationError instanceof ApiError && operationError.code === 'LIST_NOT_FOUND') {
        reload();
      }
      setDeleteError(describeListError(operationError, 'lists.deleteError'));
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

  const handleRetryLoad = () => {
    reload();
    focusTitle();
  };

  const initialLoading = loading && lists.length === 0;
  const pageError = error !== null && lists.length === 0 && !loading;
  const listError = error !== null ? describeListError(error, 'lists.loadError') : null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900">
          {t('lists.title')}
        </h1>
        {!initialLoading && (
          <button
            type="button"
            onClick={(event) => openForm(event.currentTarget, { kind: 'create' })}
            className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white"
          >
            {t('lists.new')}
          </button>
        )}
      </div>

      {formState?.kind === 'create' && (
        <ListNameForm
          key="create"
          titleKey="lists.new"
          onSubmit={submitCreate}
          onCancel={closeForm}
        />
      )}
      {formState?.kind === 'rename' && (
        <ListNameForm
          key={`rename-${formState.list.id}`}
          titleKey="lists.rename"
          initialName={formState.list.name}
          onSubmit={(name) => submitRename(formState.list.id, name)}
          onCancel={closeForm}
        />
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
        <p role="status" className="text-slate-700">
          {t('lists.loading')}
        </p>
      ) : pageError && listError ? (
        <div role="alert" className="flex flex-col gap-2 text-red-700">
          <p>{t(listError.messageKey)}</p>
          {listError.correlationId && (
            <p>{t('error.correlationId', { id: listError.correlationId })}</p>
          )}
          <button
            type="button"
            onClick={handleRetryLoad}
            className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('common.retry')}
          </button>
        </div>
      ) : lists.length === 0 ? (
        <div className="flex flex-col gap-1">
          <p className="font-medium text-slate-900">{t('lists.empty.title')}</p>
          <p className="text-slate-700">{t('lists.empty.body')}</p>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {lists.map((list, index) => (
              <li
                key={list.id}
                ref={index === lists.length - 1 ? listEndRef : undefined}
                tabIndex={index === lists.length - 1 ? -1 : undefined}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2"
              >
                <span className="text-slate-900">{list.name}</span>
                <div className="flex gap-2">
                  <Link
                    to={`/listas/${encodeURIComponent(list.id)}`}
                    className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
                  >
                    {t('lists.open', { nombre: list.name })}
                  </Link>
                  <button
                    type="button"
                    onClick={(event) => openForm(event.currentTarget, { kind: 'rename', list })}
                    className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
                  >
                    {t('lists.rename')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDeleteDialog(list)}
                    className="rounded border border-red-300 px-2 py-1 text-sm text-red-700"
                  >
                    {t('lists.delete', { nombre: list.name })}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {listError && (
            <div role="alert" className="text-sm text-red-700">
              <p>{t(listError.messageKey)}</p>
              {listError.correlationId && (
                <p>{t('error.correlationId', { id: listError.correlationId })}</p>
              )}
            </div>
          )}
          {hasMore && (
            <button
              type="button"
              aria-disabled={loadingMore || undefined}
              onClick={handleLoadMore}
              className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
            >
              {t('filter.loadMore')}
            </button>
          )}
          {loadingMore && (
            <p role="status" className="text-slate-700">
              {t('common.loading')}
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={deletingList !== null}
        title={deletingList ? t('lists.deleteDialog.title', { nombre: deletingList.name }) : ''}
        body={t('lists.deleteDialog.body')}
        confirmLabel={t('lists.deleteDialog.confirm')}
        cancelLabel={t('lists.deleteDialog.keep')}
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
