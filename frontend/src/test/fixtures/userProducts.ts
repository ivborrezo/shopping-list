import { json } from './http';
import type { UserProduct, UserProductPage } from '../../api/types';
import { BASE_PRODUCT_MILK, CATEGORY_BAKERY, CATEGORY_DAIRY } from './catalog';

const OWNER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

export const USER_PRODUCT_MILK: UserProduct = {
  id: '11111111-1111-4111-8111-111111111112',
  ownerId: OWNER_ID,
  name: 'Leche de casa',
  description: 'Leche entera de la tienda',
  categoryId: CATEGORY_DAIRY.id,
  basedOnBaseId: BASE_PRODUCT_MILK.id,
  defaultUnit: 'L',
  calories: 64,
  caloriesPer: 'ML',
  shareWithListMembers: false,
  shareWithFriends: false,
  isActive: true,
};

export const USER_PRODUCT_BREAD: UserProduct = {
  id: '22222222-2222-4222-8222-222222222221',
  ownerId: OWNER_ID,
  name: 'Pan casero',
  description: null,
  categoryId: CATEGORY_BAKERY.id,
  basedOnBaseId: null,
  defaultUnit: 'UNIT',
  calories: null,
  caloriesPer: 'UNIT',
  shareWithListMembers: false,
  shareWithFriends: false,
  isActive: true,
};

export const USER_PRODUCT_EGGS: UserProduct = {
  id: '33333333-3333-4333-8333-333333333331',
  ownerId: OWNER_ID,
  name: 'Huevos de granja',
  description: null,
  categoryId: CATEGORY_DAIRY.id,
  basedOnBaseId: null,
  defaultUnit: 'DOZEN',
  calories: 155,
  caloriesPer: 'UNIT',
  shareWithListMembers: false,
  shareWithFriends: false,
  isActive: true,
};

export function makeUserProduct(index: number): UserProduct {
  return {
    id: `user-product-${index}`,
    ownerId: OWNER_ID,
    name: `Producto propio ${index}`,
    description: null,
    categoryId: CATEGORY_DAIRY.id,
    basedOnBaseId: null,
    defaultUnit: 'UNIT',
    calories: null,
    caloriesPer: 'UNIT',
    shareWithListMembers: false,
    shareWithFriends: false,
    isActive: true,
  };
}

export function userProductPageResponse(
  content: UserProduct[],
  meta: Partial<Pick<UserProductPage, 'page' | 'size' | 'totalElements'>> = {},
): Response {
  return json({
    content,
    page: meta.page ?? 0,
    size: meta.size ?? 20,
    totalElements: meta.totalElements ?? content.length,
  });
}
