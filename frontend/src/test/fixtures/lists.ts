import { json } from './http';
import type { ListItem, ListPage, ShoppingList, ShoppingListSummary } from '../../api/types';

const TIMESTAMP = '2026-01-01T10:00:00Z';

export const LIST_1: ShoppingListSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  ownerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Compra semanal',
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

export const LIST_2: ShoppingListSummary = {
  id: '22222222-2222-4222-8222-222222222222',
  ownerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Cena del sábado',
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

export const LIST_3: ShoppingListSummary = {
  id: '33333333-3333-4333-8333-333333333333',
  ownerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Despensa',
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

export const LIST_ITEM_MILK: ListItem = {
  id: '44444444-4444-4444-8444-444444444441',
  productId: '5b597bf7-446e-463e-a2f9-839c360a01cc',
  productType: 'BASE',
  displayName: 'Leche entera',
  purchased: false,
  addedAt: '2026-01-01T10:00:00Z',
};

export const LIST_ITEM_BREAD: ListItem = {
  id: '44444444-4444-4444-8444-444444444442',
  productId: '12265c1a-f76d-4daa-9245-1aa29d751b34',
  productType: 'BASE',
  displayName: 'Pan de molde',
  purchased: false,
  addedAt: '2026-01-01T10:01:00Z',
};

export const LIST_ITEM_OWN_MILK: ListItem = {
  id: '44444444-4444-4444-8444-444444444443',
  productId: '11111111-1111-4111-8111-111111111112',
  productType: 'USER',
  displayName: 'Leche de casa',
  purchased: false,
  addedAt: '2026-01-01T10:02:00Z',
};

export function makeListItem(index: number, overrides: Partial<ListItem> = {}): ListItem {
  return {
    id: `item-${index}`,
    productId: `product-${index}`,
    productType: 'BASE',
    displayName: `Producto ${index}`,
    purchased: false,
    addedAt: new Date(Date.UTC(2026, 0, 1, 10, 0, index)).toISOString(),
    ...overrides,
  };
}

export function shoppingList(
  summary: ShoppingListSummary = LIST_1,
  items: ListItem[] = [],
): ShoppingList {
  return { ...summary, items };
}

export function listPageResponse(
  content: ShoppingListSummary[],
  meta: Partial<Pick<ListPage, 'page' | 'size' | 'totalElements'>> = {},
): Response {
  return json({
    content,
    page: meta.page ?? 0,
    size: meta.size ?? 20,
    totalElements: meta.totalElements ?? content.length,
  });
}
