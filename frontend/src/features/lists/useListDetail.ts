import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, describeError, type ErrorPresentation } from '../../api/errors';
import { deleteListItem, getList, markListItemPurchased } from '../../api/lists';
import { isUnauthenticated } from '../../api/session';
import type { ListItem, ShoppingList } from '../../api/types';
import { useSession } from '../../app/session/useSession';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; list: ShoppingList };

type ItemOperation = 'mark' | 'remove';

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function insertPendingItem(items: readonly ListItem[], item: ListItem): ListItem[] {
  let insertAt = 0;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (!items[index]?.purchased) {
      insertAt = index + 1;
      break;
    }
  }
  return [...items.slice(0, insertAt), item, ...items.slice(insertAt)];
}

export function useListDetail(listId: string) {
  const navigate = useNavigate();
  const { expireSession } = useSession();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [itemErrors, setItemErrors] = useState<Record<string, ErrorPresentation>>({});
  const [pending, setPending] = useState<Record<string, ItemOperation>>({});
  const [notice, setNotice] = useState<ErrorPresentation | null>(null);
  const pendingRef = useRef<Record<string, ItemOperation>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const goToListsWithNotFoundNotice = useCallback(() => {
    navigate('/listas', {
      replace: true,
      state: { listNotice: { messageKey: 'error.listNotFound' } },
    });
  }, [navigate]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setItemErrors({});
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getList(listId, { signal: controller.signal })
      .then((list) => {
        if (active) {
          setState({ status: 'ready', list });
        }
      })
      .catch((error: unknown) => {
        if (!active || isAbortError(error)) {
          return;
        }
        if (isUnauthenticated(error)) {
          expireSession();
          return;
        }
        if (error instanceof ApiError && error.code === 'LIST_NOT_FOUND') {
          goToListsWithNotFoundNotice();
          return;
        }
        setState({ status: 'error', error });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, expireSession, goToListsWithNotFoundNotice, listId]);

  const setItemPending = useCallback((itemId: string, operation: ItemOperation | null) => {
    const next = { ...pendingRef.current };
    if (operation === null) {
      delete next[itemId];
    } else {
      next[itemId] = operation;
    }
    pendingRef.current = next;
    setPending(next);
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const dismissItemError = useCallback((itemId: string) => {
    setItemErrors((current) => {
      if (!(itemId in current)) {
        return current;
      }
      const next = { ...current };
      delete next[itemId];
      return next;
    });
  }, []);

  const addItem = useCallback((item: ListItem) => {
    setState((current) => {
      if (current.status !== 'ready') {
        return current;
      }
      return {
        status: 'ready',
        list: {
          ...current.list,
          items: insertPendingItem(current.list.items, item),
        },
      };
    });
  }, []);

  const handleItemOperationError = useCallback(
    (itemId: string, operation: ItemOperation, error: unknown) => {
      if (isUnauthenticated(error)) {
        expireSession();
        return;
      }
      if (error instanceof ApiError && error.code === 'LIST_NOT_FOUND') {
        goToListsWithNotFoundNotice();
        return;
      }
      if (error instanceof ApiError && error.code === 'LIST_ITEM_NOT_FOUND') {
        setNotice({ messageKey: 'error.itemNotFound', correlationId: null });
        dismissItemError(itemId);
        reload();
        return;
      }
      const fallbackKey =
        operation === 'mark' ? 'listDetail.item.markError' : 'listDetail.item.removeError';
      setItemErrors((current) => ({
        ...current,
        [itemId]: describeError(error, fallbackKey),
      }));
    },
    [dismissItemError, expireSession, goToListsWithNotFoundNotice, reload],
  );

  const markPurchased = useCallback(
    async (item: ListItem): Promise<boolean> => {
      if (pendingRef.current[item.id] !== undefined) {
        return false;
      }
      setItemPending(item.id, 'mark');
      dismissItemError(item.id);
      try {
        const updated = await markListItemPurchased(listId, item.id);
        if (!mountedRef.current) {
          return false;
        }
        setState((current) => {
          if (current.status !== 'ready') {
            return current;
          }
          const remaining = current.list.items.filter((entry) => entry.id !== item.id);
          return {
            status: 'ready',
            list: { ...current.list, items: [...remaining, updated] },
          };
        });
        return true;
      } catch (error) {
        if (!mountedRef.current) {
          return false;
        }
        handleItemOperationError(item.id, 'mark', error);
        return false;
      } finally {
        if (mountedRef.current) {
          setItemPending(item.id, null);
        }
      }
    },
    [dismissItemError, handleItemOperationError, listId, setItemPending],
  );

  const removeItem = useCallback(
    async (item: ListItem): Promise<boolean> => {
      if (pendingRef.current[item.id] !== undefined) {
        return false;
      }
      setItemPending(item.id, 'remove');
      dismissItemError(item.id);
      try {
        await deleteListItem(listId, item.id);
        if (!mountedRef.current) {
          return false;
        }
        setState((current) => {
          if (current.status !== 'ready') {
            return current;
          }
          return {
            status: 'ready',
            list: {
              ...current.list,
              items: current.list.items.filter((entry) => entry.id !== item.id),
            },
          };
        });
        return true;
      } catch (error) {
        if (!mountedRef.current) {
          return false;
        }
        handleItemOperationError(item.id, 'remove', error);
        return false;
      } finally {
        if (mountedRef.current) {
          setItemPending(item.id, null);
        }
      }
    },
    [dismissItemError, handleItemOperationError, listId, setItemPending],
  );

  return {
    state,
    itemErrors,
    pending,
    notice,
    reload,
    addItem,
    markPurchased,
    removeItem,
    dismissNotice,
    dismissItemError,
  };
}
