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

export interface Category {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface CategoryPage {
  content: Category[];
  page: number;
  size: number;
  totalElements: number;
}

export type ProductUnit = 'KG' | 'G' | 'L' | 'ML' | 'UNIT' | 'DOZEN';

export type CaloriesPer = 'G' | 'ML' | 'UNIT';

export interface BaseProduct {
  id: string;
  code: string;
  categoryId: string;
  defaultUnit: ProductUnit;
  calories: number | null;
  caloriesPer: CaloriesPer;
  isActive: boolean;
  name: string;
  description: string | null;
}

export interface BaseProductPage {
  content: BaseProduct[];
  page: number;
  size: number;
  totalElements: number;
}
