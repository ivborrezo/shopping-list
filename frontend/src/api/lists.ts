import { httpClient } from './httpClient';
import type { CreateListRequest, ListPage, ShoppingList, UpdateListRequest } from './types';

export interface ListPageQuery {
  page: number;
  size: number;
  signal: AbortSignal;
}

export function getLists({ page, size, signal }: ListPageQuery): Promise<ListPage> {
  const query = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  return httpClient.get<ListPage>(`/lists?${query.toString()}`, { signal });
}

export function createList(name: string): Promise<ShoppingList> {
  const body: CreateListRequest = { name };
  return httpClient.post<ShoppingList>('/lists', body);
}

export function renameList(id: string, name: string): Promise<ShoppingList> {
  const body: UpdateListRequest = { name };
  return httpClient.patch<ShoppingList>(`/lists/${encodeURIComponent(id)}`, body);
}

export function deleteList(id: string): Promise<void> {
  return httpClient.delete(`/lists/${encodeURIComponent(id)}`);
}
