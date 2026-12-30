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
  addedAt: string;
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

export interface AddListItemRequest {
  productId: string;
  productType: ProductType;
}

export interface UpdateListItemPurchasedRequest {
  purchased: boolean;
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

export interface UserProduct {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  basedOnBaseId: string | null;
  defaultUnit: ProductUnit;
  calories: number | null;
  caloriesPer: CaloriesPer;
  shareWithListMembers: boolean;
  shareWithFriends: boolean;
  isActive: boolean;
}

export interface UserProductPage {
  content: UserProduct[];
  page: number;
  size: number;
  totalElements: number;
}

export interface CreateUserProductRequest {
  name?: string;
  description?: string | null;
  categoryId?: string | null;
  basedOnBaseId?: string | null;
  defaultUnit?: ProductUnit;
  calories?: number | null;
  caloriesPer?: CaloriesPer;
  shareWithListMembers?: boolean;
  shareWithFriends?: boolean;
}

export interface UpdateUserProductRequest {
  name?: string;
  description?: string | null;
  categoryId?: string | null;
  basedOnBaseId?: string | null;
  defaultUnit?: ProductUnit;
  calories?: number | null;
  caloriesPer?: CaloriesPer;
  shareWithListMembers?: boolean;
  shareWithFriends?: boolean;
  isActive?: boolean;
}
