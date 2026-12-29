import { json } from './http';
import type { BaseProduct, BaseProductPage, Category, CategoryPage } from '../../api/types';

export const CATEGORY_DAIRY: Category = {
  id: 'b999fa7d-ee1b-4d2b-a15f-9aa29fc1f8bc',
  code: 'dairy',
  name: 'Lácteos',
  isActive: true,
};

export const CATEGORY_BAKERY: Category = {
  id: 'ad2a6f2d-e687-4d68-a8e8-45ec880b1b81',
  code: 'bakery',
  name: 'Panadería',
  isActive: true,
};

export const CATEGORY_PRODUCE: Category = {
  id: 'f6193a6a-e5ff-4d08-a330-44db1bab04c2',
  code: 'produce',
  name: 'Frutas y verduras',
  isActive: true,
};

export function makeCategory(index: number): Category {
  return {
    id: `cat-${index}`,
    code: `category_${index}`,
    name: `Categoría ${index}`,
    isActive: true,
  };
}

export const BASE_PRODUCT_MILK: BaseProduct = {
  id: '5b597bf7-446e-463e-a2f9-839c360a01cc',
  code: 'whole_milk',
  categoryId: CATEGORY_DAIRY.id,
  defaultUnit: 'L',
  calories: null,
  caloriesPer: 'ML',
  isActive: true,
  name: 'Leche entera',
  description: 'Leche de vaca entera, sin desnatar',
};

export const BASE_PRODUCT_BREAD: BaseProduct = {
  id: '12265c1a-f76d-4daa-9245-1aa29d751b34',
  code: 'sliced_bread',
  categoryId: CATEGORY_BAKERY.id,
  defaultUnit: 'UNIT',
  calories: null,
  caloriesPer: 'UNIT',
  isActive: true,
  name: 'Pan de molde',
  description: null,
};

export function makeBaseProduct(index: number): BaseProduct {
  return {
    id: `product-${index}`,
    code: `product_${index}`,
    categoryId: CATEGORY_DAIRY.id,
    defaultUnit: 'UNIT',
    calories: null,
    caloriesPer: 'UNIT',
    isActive: true,
    name: `Producto ${index}`,
    description: null,
  };
}

export function categoryPageResponse(
  content: Category[],
  meta: Partial<Pick<CategoryPage, 'page' | 'size' | 'totalElements'>> = {},
): Response {
  return json({
    content,
    page: meta.page ?? 0,
    size: meta.size ?? 20,
    totalElements: meta.totalElements ?? content.length,
  });
}

export function baseProductPageResponse(
  content: BaseProduct[],
  meta: Partial<Pick<BaseProductPage, 'page' | 'size' | 'totalElements'>> = {},
): Response {
  return json({
    content,
    page: meta.page ?? 0,
    size: meta.size ?? 20,
    totalElements: meta.totalElements ?? content.length,
  });
}
