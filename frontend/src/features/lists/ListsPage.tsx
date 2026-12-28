import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/errors';
import { isUnauthenticated } from '../../api/session';
import type { ShoppingListSummary } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useSession } from '../../app/session/useSession';
import { ListNameForm } from './ListNameForm';
import { describeListError, useLists, type ListErrorPresentation } from './useLists';

type FormState = { kind: 'create' } | { kind: 'rename'; list: ShoppingListSummary } | null;

export function ListsPage() {
  const { t } = useTranslation();
  const { expireSession } = useSession();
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

  useEffect(() => {
    if (isUnauthenticated(error)) {
      expireSession();
    }
  }, [error, expireSession]);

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

  const submitCreate = async (name: string) => {
    try {
      await createList(name);
      setFormState(null);
    } catch (operationError) {
      handleOperationFailure(operationError);
      throw operationError;
    }
  };

  const submitRename = async (id: string, name: string) => {
    try {
      await renameList(id, name);
      setFormState(null);
    } catch (operationError) {
      handleOperationFailure(operationError);
      throw operationError;
    }
  };

  const openDeleteDialog = (list: ShoppingListSummary) => {
    setDeleteError(null);
    setDeletingList(list);
  };

  const closeDeleteDialog = () => {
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

  const initialLoading = loading && lists.length === 0;
  const pageError = error !== null && lists.length === 0 && !loading;
  const listError = error !== null ? describeListError(error, 'lists.loadError') : null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">{t('lists.title')}</h1>
        {!initialLoading && (
          <button
            type="button"
            onClick={() => setFormState({ kind: 'create' })}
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
          onCancel={() => setFormState(null)}
        />
      )}
      {formState?.kind === 'rename' && (
        <ListNameForm
          key={`rename-${formState.list.id}`}
          titleKey="lists.rename"
          initialName={formState.list.name}
          onSubmit={(name) => submitRename(formState.list.id, name)}
          onCancel={() => setFormState(null)}
        />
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
            onClick={reload}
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
            {lists.map((list) => (
              <li
                key={list.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2"
              >
                <span className="text-slate-900">{list.name}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFormState({ kind: 'rename', list })}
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
              onClick={loadNextPage}
              disabled={loadingMore}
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
        onConfirm={confirmDelete}
        onCancel={closeDeleteDialog}
      />
    </section>
  );
}
