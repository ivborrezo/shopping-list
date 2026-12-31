import { useCallback, useMemo, useState } from 'react';
import type { Category, UserProduct } from '../../api/types';
import { useCategoryTranslation } from '../../api/useCategoryTranslation';
import { usePagedList, type FetchPageParams } from '../../api/usePagedList';
import { deleteUserProduct, getUserProducts } from '../../api/userProducts';

export interface CreatedProductNotice {
  id: string;
  name: string;
}

export interface OwnProductsNotice {
  messageKey: string;
}

export interface OwnProductsRouteState {
  createdProduct?: CreatedProductNotice;
  updatedProduct?: UserProduct;
  notice?: OwnProductsNotice;
  removedProductId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function readOwnProductsRouteState(state: unknown): OwnProductsRouteState {
  if (!isRecord(state)) {
    return {};
  }
  const result: OwnProductsRouteState = {};
  if (isRecord(state.createdProduct)) {
    const { id, name } = state.createdProduct;
    if (typeof id === 'string' && typeof name === 'string') {
      result.createdProduct = { id, name };
    }
  }
  if (isRecord(state.updatedProduct) && typeof state.updatedProduct.id === 'string') {
    result.updatedProduct = state.updatedProduct as unknown as UserProduct;
  }
  if (isRecord(state.notice) && typeof state.notice.messageKey === 'string') {
    result.notice = { messageKey: state.notice.messageKey };
  }
  if (typeof state.removedProductId === 'string') {
    result.removedProductId = state.removedProductId;
  }
  return result;
}

interface ProductOverrides {
  key: string;
  byId: ReadonlyMap<string, UserProduct>;
}

const EMPTY_OVERRIDES: ReadonlyMap<string, UserProduct> = new Map();
const EMPTY_REMOVED: ReadonlySet<string> = new Set();

export interface UseOwnProductsOptions {
  enabled?: boolean;
}

export function useOwnProducts({ enabled = true }: UseOwnProductsOptions = {}) {
  const [category, setCategory] = useState<Category | null>(null);
  useCategoryTranslation(category, setCategory);
  const [removed, setRemoved] = useState<{ key: string; ids: ReadonlySet<string> }>({
    key: '',
    ids: new Set(),
  });
  const [updated, setUpdated] = useState<ProductOverrides>({ key: '', byId: EMPTY_OVERRIDES });
  const filterKey = category?.id ?? '';

  const fetchPage = useCallback(
    (params: FetchPageParams) =>
      getUserProducts({
        ...params,
        categoryId: category?.id ?? null,
      }),
    [category],
  );

  const paged = usePagedList<UserProduct>({
    fetchPage,
    resetKey: filterKey,
    enabled,
  });
  const { items, reload } = paged;

  const activeRemoved = removed.key === filterKey ? removed.ids : EMPTY_REMOVED;
  const activeUpdated = updated.key === filterKey ? updated.byId : EMPTY_OVERRIDES;

  const products = useMemo(
    () =>
      items
        .map((product) => activeUpdated.get(product.id) ?? product)
        .filter(
          (product) =>
            product.isActive &&
            !activeRemoved.has(product.id) &&
            (category === null || product.categoryId === category.id),
        ),
    [items, activeRemoved, activeUpdated, category],
  );

  const selectCategory = useCallback((next: Category | null) => {
    setCategory(next);
    setRemoved({ key: next?.id ?? '', ids: new Set() });
    setUpdated({ key: next?.id ?? '', byId: new Map() });
  }, []);

  const removeProductFromList = useCallback(
    (id: string) => {
      setRemoved((current) => {
        const ids = new Set(current.key === filterKey ? current.ids : []);
        ids.add(id);
        return { key: filterKey, ids };
      });
      reload();
    },
    [filterKey, reload],
  );

  const updateProductInList = useCallback(
    (product: UserProduct) => {
      setUpdated((current) => {
        const byId = new Map(current.key === filterKey ? current.byId : []);
        byId.set(product.id, product);
        return { key: filterKey, byId };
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
    updateProductInList,
  };
}
