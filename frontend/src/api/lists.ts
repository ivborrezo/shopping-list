import { httpClient, type RequestOptions } from './httpClient';
import type {
  AddListItemRequest,
  CreateListRequest,
  ListItem,
  ListPage,
  ProductType,
  ShoppingList,
  UpdateListItemPurchasedRequest,
  UpdateListRequest,
} from './types';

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

export function getList(id: string, options: RequestOptions = {}): Promise<ShoppingList> {
  return httpClient.get<ShoppingList>(`/lists/${encodeURIComponent(id)}`, options);
}

export function addListItem(
  listId: string,
  productId: string,
  productType: ProductType,
): Promise<ListItem> {
  const body: AddListItemRequest = { productId, productType };
  return httpClient.post<ListItem>(`/lists/${encodeURIComponent(listId)}/items`, body);
}

export function setListItemPurchased(
  listId: string,
  itemId: string,
  purchased: boolean,
): Promise<ListItem> {
  const body: UpdateListItemPurchasedRequest = { purchased };
  return httpClient.patch<ListItem>(
    `/lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`,
    body,
  );
}

export function deleteListItem(listId: string, itemId: string): Promise<void> {
  return httpClient.delete(
    `/lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`,
  );
}
