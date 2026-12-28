import { json } from './http';
import type { ListPage, ShoppingListSummary } from '../../api/types';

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
