import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, describeError, type ErrorPresentation } from '../../api/errors';
import { deleteListItem, getList, setListItemPurchased } from '../../api/lists';
import { isUnauthenticated } from '../../api/session';
import type { ListItem, ShoppingList } from '../../api/types';
import { useSession } from '../../app/session/useSession';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; list: ShoppingList };

type ItemOperation = 'toggle' | 'remove';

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

function sortByGroupAndAddedAt(
  items: readonly ListItem[],
  receivedOrder: Readonly<Record<string, number>>,
): ListItem[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      if (left.item.purchased !== right.item.purchased) {
        return left.item.purchased ? 1 : -1;
      }
      const leftAddedAt = Date.parse(left.item.addedAt);
      const rightAddedAt = Date.parse(right.item.addedAt);
      if (
        !Number.isNaN(leftAddedAt) &&
        !Number.isNaN(rightAddedAt) &&
        leftAddedAt !== rightAddedAt
      ) {
        return leftAddedAt - rightAddedAt;
      }
      const leftOrder = receivedOrder[left.item.id] ?? left.index;
      const rightOrder = receivedOrder[right.item.id] ?? right.index;
      if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }
      return left.index - right.index;
    })
    .map(({ item }) => item);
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
  const receivedOrderRef = useRef<Record<string, number>>({});
  const nextOrderRef = useRef(0);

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
          const receivedOrder: Record<string, number> = {};
          list.items.forEach((entry, index) => {
            receivedOrder[entry.id] = index;
          });
          receivedOrderRef.current = receivedOrder;
          nextOrderRef.current = list.items.length;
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
    receivedOrderRef.current = {
      ...receivedOrderRef.current,
      [item.id]: nextOrderRef.current,
    };
    nextOrderRef.current += 1;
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
        operation === 'toggle' ? 'listDetail.item.toggleError' : 'listDetail.item.removeError';
      setItemErrors((current) => ({
        ...current,
        [itemId]: describeError(error, fallbackKey),
      }));
    },
    [dismissItemError, expireSession, goToListsWithNotFoundNotice, reload],
  );

  const setPurchased = useCallback(
    async (item: ListItem, purchased: boolean): Promise<boolean> => {
      if (pendingRef.current[item.id] !== undefined) {
        return false;
      }
      setItemPending(item.id, 'toggle');
      dismissItemError(item.id);
      try {
        const updated = await setListItemPurchased(listId, item.id, purchased);
        if (!mountedRef.current) {
          return false;
        }
        setState((current) => {
          if (current.status !== 'ready') {
            return current;
          }
          const replaced = current.list.items.map((entry) =>
            entry.id === item.id ? updated : entry,
          );
          return {
            status: 'ready',
            list: {
              ...current.list,
              items: sortByGroupAndAddedAt(replaced, receivedOrderRef.current),
            },
          };
        });
        return true;
      } catch (error) {
        if (!mountedRef.current) {
          return false;
        }
        handleItemOperationError(item.id, 'toggle', error);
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
    setPurchased,
    removeItem,
    dismissNotice,
    dismissItemError,
  };
}
