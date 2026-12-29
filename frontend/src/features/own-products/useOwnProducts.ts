import { useCallback, useMemo, useState } from 'react';
import type { Category, UserProduct } from '../../api/types';
import { usePagedList, type FetchPageParams } from '../../api/usePagedList';
import { deleteUserProduct, getUserProducts } from '../../api/userProducts';

interface RemovedProducts {
  key: string;
  ids: ReadonlySet<string>;
}

const EMPTY_REMOVED: ReadonlySet<string> = new Set();

export function useOwnProducts() {
  const [category, setCategory] = useState<Category | null>(null);
  const [removed, setRemoved] = useState<RemovedProducts>({ key: '', ids: new Set() });
  const filterKey = category?.id ?? '';

  const fetchPage = useCallback(
    (params: FetchPageParams) =>
      getUserProducts({
        ...params,
        categoryId: category?.id ?? null,
      }),
    [category],
  );

  const paged = usePagedList<UserProduct>({ fetchPage, resetKey: filterKey });
  const { items } = paged;

  const activeRemoved = removed.key === filterKey ? removed.ids : EMPTY_REMOVED;

  const products = useMemo(
    () => items.filter((product) => product.isActive && !activeRemoved.has(product.id)),
    [items, activeRemoved],
  );

  const selectCategory = useCallback((next: Category | null) => {
    setCategory(next);
    setRemoved({ key: next?.id ?? '', ids: new Set() });
  }, []);

  const removeProductFromList = useCallback(
    (id: string) => {
      setRemoved((current) => {
        const ids = new Set(current.key === filterKey ? current.ids : []);
        ids.add(id);
        return { key: filterKey, ids };
      });
    },
    [filterKey],
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      await deleteUserProduct(id);
      removeProductFromList(id);
    },
    [removeProductFromList],
  );

  return {
    ...paged,
    products,
    category,
    selectCategory,
    deleteProduct,
    removeProductFromList,
  };
}
