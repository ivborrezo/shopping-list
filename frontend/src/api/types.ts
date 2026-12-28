export interface SessionUser {
  id: string;
  name?: string;
  email?: string;
}

export interface SessionResponse {
  user: SessionUser;
}

export interface LogoutResponse {
  continueUrl: string;
}

export type ProductType = 'BASE' | 'USER';

export interface ListItem {
  id: string;
  productId: string;
  productType: ProductType;
  displayName: string;
  purchased: boolean;
}

export interface ShoppingListSummary {
  id: string;
  ownerId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShoppingList extends ShoppingListSummary {
  items: ListItem[];
}

export interface ListPage {
  content: ShoppingListSummary[];
  page: number;
  size: number;
  totalElements: number;
}

export interface CreateListRequest {
  name: string;
}

export interface UpdateListRequest {
  name?: string | null;
}

export interface AddListItemRequest {
  productId: string;
  productType: ProductType;
}

export interface UpdateListItemPurchasedRequest {
  purchased: boolean;
}
