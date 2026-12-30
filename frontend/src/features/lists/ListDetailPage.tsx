import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { describeError } from '../../api/errors';
import { isUnauthenticated } from '../../api/session';
import type { ListItem } from '../../api/types';
import { useSession } from '../../app/session/useSession';
import { AddToListPanel } from './AddToListPanel';
import { useListDetail } from './useListDetail';

interface ItemErrorNoticeProps {
  messageKey: string;
  correlationId: string | null;
  onDismiss: () => void;
}

function ItemErrorNotice({ messageKey, correlationId, onDismiss }: ItemErrorNoticeProps) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-2 text-sm text-red-700"
    >
      <div>
        <p>{t(messageKey)}</p>
        {correlationId && <p className="mt-1">{t('error.correlationId', { id: correlationId })}</p>}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-900"
      >
        {t('common.dismissNotice')}
      </button>
    </div>
  );
}

type FocusRequest =
  | { id: number; kind: 'itemToggle'; itemId: string }
  | { id: number; kind: 'itemRemove'; itemId: string }
  | { id: number; kind: 'heading' };

interface ListItemRowProps {
  item: ListItem;
  pendingOperation: 'toggle' | 'remove' | undefined;
  error: { messageKey: string; correlationId: string | null } | undefined;
  onToggle: (item: ListItem, purchased: boolean) => void;
  onRemove: (item: ListItem) => void;
  onDismissError: (itemId: string) => void;
}

function ListItemRow({
  item,
  pendingOperation,
  error,
  onToggle,
  onRemove,
  onDismissError,
}: ListItemRowProps) {
  const { t } = useTranslation();
  return (
    <li
      data-item-id={item.id}
      className="flex flex-col gap-2 rounded border border-slate-200 bg-white px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-900">{item.displayName}</span>
          <span className="flex items-center gap-1 text-sm text-slate-600">
            {item.purchased && <span aria-hidden="true">✓</span>}
            <span>
              {item.purchased ? t('listDetail.item.purchased') : t('listDetail.item.pending')}
            </span>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-action="toggle"
            aria-pressed={item.purchased}
            aria-disabled={pendingOperation !== undefined || undefined}
            aria-busy={pendingOperation === 'toggle' || undefined}
            onClick={() => {
              if (pendingOperation === undefined) {
                onToggle(item, !item.purchased);
              }
            }}
            className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
          >
            {t('listDetail.item.toggle', { nombre: item.displayName })}
          </button>
          <button
            type="button"
            data-action="remove"
            aria-disabled={pendingOperation !== undefined || undefined}
            aria-busy={pendingOperation === 'remove' || undefined}
            onClick={() => {
              if (pendingOperation === undefined) {
                onRemove(item);
              }
            }}
            className="rounded border border-red-300 px-2 py-1 text-sm text-red-700"
          >
            {t('listDetail.item.remove', { nombre: item.displayName })}
          </button>
        </div>
      </div>
      {error && (
        <ItemErrorNotice
          messageKey={error.messageKey}
          correlationId={error.correlationId}
          onDismiss={() => onDismissError(item.id)}
        />
      )}
    </li>
  );
}

export function ListDetailPage({ listId: listIdProp }: { listId?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const listId = listIdProp ?? params.id;
  const { expireSession } = useSession();
  const {
    state,
    itemErrors,
    pending,
    notice,
    reload,
    addItem,
    setPurchased,
    removeItem,
    dismissNotice,
    dismissItemError,
  } = useListDetail(listId ?? '');
  const [purchasedState, setPurchasedState] = useState<{
    listId: string | undefined;
    visible: boolean;
  }>({ listId, visible: true });
  const purchasedVisible = purchasedState.listId === listId ? purchasedState.visible : true;
  const setPurchasedVisible = (updater: (visible: boolean) => boolean) => {
    setPurchasedState((current) => {
      const currentVisible = current.listId === listId ? current.visible : true;
      return { listId, visible: updater(currentVisible) };
    });
  };
  const purchasedListId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const focusRequestCounterRef = useRef(0);
  const handledFocusRequestRef = useRef<number | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  useEffect(() => {
    if (state.status === 'error' && isUnauthenticated(state.error)) {
      expireSession();
    }
  }, [state, expireSession]);

  useEffect(() => {
    if (
      focusRequest === null ||
      state.status !== 'ready' ||
      handledFocusRequestRef.current === focusRequest.id
    ) {
      return;
    }
    handledFocusRequestRef.current = focusRequest.id;
    if (focusRequest.kind === 'itemRemove' || focusRequest.kind === 'itemToggle') {
      const actionSelector = focusRequest.kind === 'itemRemove' ? 'remove' : 'toggle';
      const rows = sectionRef.current?.querySelectorAll<HTMLElement>('li[data-item-id]') ?? [];
      for (const row of rows) {
        if (row.dataset.itemId === focusRequest.itemId) {
          const button = row.querySelector<HTMLButtonElement>(
            `button[data-action="${actionSelector}"]`,
          );
          if (button) {
            button.focus({ preventScroll: true });
            return;
          }
        }
      }
    }
    titleRef.current?.focus({ preventScroll: true });
  }, [focusRequest, state]);

  const goToListsWithNotFoundNotice = () => {
    navigate('/listas', {
      replace: true,
      state: { listNotice: { messageKey: 'error.listNotFound' } },
    });
  };

  if (state.status === 'error' && isUnauthenticated(state.error)) {
    return null;
  }

  const loadErrorPresentation =
    state.status === 'error' ? describeError(state.error, 'listDetail.loadError') : null;
  const pendingItems =
    state.status === 'ready' ? state.list.items.filter((item) => !item.purchased) : [];
  const purchasedItems =
    state.status === 'ready' ? state.list.items.filter((item) => item.purchased) : [];
  const visibleItemIds = [
    ...pendingItems.map((item) => item.id),
    ...(purchasedVisible ? purchasedItems.map((item) => item.id) : []),
  ];

  const requestItemFocus = (itemId: string, kind: 'itemToggle' | 'itemRemove') => {
    focusRequestCounterRef.current += 1;
    setFocusRequest({ id: focusRequestCounterRef.current, kind, itemId });
  };

  const requestHeadingFocus = () => {
    focusRequestCounterRef.current += 1;
    setFocusRequest({ id: focusRequestCounterRef.current, kind: 'heading' });
  };

  const handleToggle = async (item: ListItem, purchased: boolean) => {
    const succeeded = await setPurchased(item, purchased);
    if (succeeded) {
      requestItemFocus(item.id, 'itemToggle');
    }
  };

  const handleRemove = async (item: ListItem) => {
    const index = visibleItemIds.indexOf(item.id);
    const nextItemId =
      index >= 0 ? (visibleItemIds[index + 1] ?? visibleItemIds[index - 1] ?? null) : null;
    const succeeded = await removeItem(item);
    if (!succeeded) {
      return;
    }
    if (nextItemId === null) {
      requestHeadingFocus();
    } else {
      requestItemFocus(nextItemId, 'itemRemove');
    }
  };

  return (
    <section ref={sectionRef} className="flex flex-col gap-4">
      <Link to="/listas" className="w-fit text-sm font-medium text-slate-900 underline">
        {t('listDetail.back')}
      </Link>

      {state.status === 'ready' && (
        <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900">
          {state.list.name}
        </h1>
      )}

      {notice && (
        <ItemErrorNotice
          messageKey={notice.messageKey}
          correlationId={notice.correlationId}
          onDismiss={dismissNotice}
        />
      )}

      {state.status === 'loading' && (
        <p role="status" aria-live="polite" className="text-slate-700">
          {t('common.loading')}
        </p>
      )}

      {state.status === 'error' && loadErrorPresentation && (
        <div role="alert" className="flex flex-col gap-2 text-red-700">
          <p>{t(loadErrorPresentation.messageKey)}</p>
          {loadErrorPresentation.correlationId && (
            <p>{t('error.correlationId', { id: loadErrorPresentation.correlationId })}</p>
          )}
          <button
            type="button"
            onClick={reload}
            className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('common.retry')}
          </button>
        </div>
      )}

      {state.status === 'ready' && (
        <>
          {state.list.items.length === 0 ? (
            <div className="flex flex-col gap-1">
              <p className="font-medium text-slate-900">{t('listDetail.empty.title')}</p>
              <p className="text-slate-700">{t('listDetail.empty.body')}</p>
            </div>
          ) : (
            <>
              {pendingItems.length > 0 && (
                <ul
                  aria-live="polite"
                  aria-relevant="additions removals"
                  className="flex flex-col gap-2"
                >
                  {pendingItems.map((item) => (
                    <ListItemRow
                      key={item.id}
                      item={item}
                      pendingOperation={pending[item.id]}
                      error={itemErrors[item.id]}
                      onToggle={(target, purchased) => {
                        void handleToggle(target, purchased);
                      }}
                      onRemove={(target) => {
                        void handleRemove(target);
                      }}
                      onDismissError={dismissItemError}
                    />
                  ))}
                </ul>
              )}
              {purchasedItems.length > 0 && (
                <button
                  type="button"
                  aria-expanded={purchasedVisible}
                  aria-controls={purchasedVisible ? purchasedListId : undefined}
                  onClick={() => setPurchasedVisible((visible) => !visible)}
                  className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
                >
                  {purchasedVisible
                    ? t('listDetail.purchased.hide')
                    : t('listDetail.purchased.show')}
                </button>
              )}
              {purchasedItems.length > 0 && purchasedVisible && (
                <ul
                  id={purchasedListId}
                  aria-live="polite"
                  aria-relevant="additions removals"
                  className="flex flex-col gap-2"
                >
                  {purchasedItems.map((item) => (
                    <ListItemRow
                      key={item.id}
                      item={item}
                      pendingOperation={pending[item.id]}
                      error={itemErrors[item.id]}
                      onToggle={(target, purchased) => {
                        void handleToggle(target, purchased);
                      }}
                      onRemove={(target) => {
                        void handleRemove(target);
                      }}
                      onDismissError={dismissItemError}
                    />
                  ))}
                </ul>
              )}
            </>
          )}

          {listId !== undefined && (
            <AddToListPanel
              listId={listId}
              onItemAdded={addItem}
              onListNotFound={goToListsWithNotFoundNotice}
            />
          )}
        </>
      )}
    </section>
  );
}
