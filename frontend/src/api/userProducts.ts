import type { RequestOptions } from './httpClient';
import { httpClient } from './httpClient';
import type {
  BaseProduct,
  CaloriesPer,
  CreateUserProductRequest,
  ProductUnit,
  UpdateUserProductRequest,
  UserProduct,
  UserProductPage,
} from './types';
import type { FetchPageParams } from './usePagedList';

export interface UserProductsQuery extends FetchPageParams {
  categoryId?: string | null;
}

export interface UserProductFormValues {
  name: string;
  description: string;
  categoryId: string | null;
  defaultUnit: ProductUnit;
  calories: number | null;
  caloriesPer: CaloriesPer;
}

export function getUserProducts({
  page,
  size,
  signal,
  categoryId,
}: UserProductsQuery): Promise<UserProductPage> {
  const query = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  if (categoryId !== undefined && categoryId !== null && categoryId !== '') {
    query.set('categoryId', categoryId);
  }
  return httpClient.get<UserProductPage>(`/user-products?${query.toString()}`, { signal });
}

export function getUserProduct(id: string, options: RequestOptions = {}): Promise<UserProduct> {
  return httpClient.get<UserProduct>(`/user-products/${encodeURIComponent(id)}`, options);
}

export function createUserProduct(body: CreateUserProductRequest): Promise<UserProduct> {
  return httpClient.post<UserProduct>('/user-products', body);
}

export function updateUserProduct(
  id: string,
  body: UpdateUserProductRequest,
): Promise<UserProduct> {
  return httpClient.patch<UserProduct>(`/user-products/${encodeURIComponent(id)}`, body);
}

export function deleteUserProduct(id: string): Promise<void> {
  return httpClient.delete(`/user-products/${encodeURIComponent(id)}`);
}

export function formValuesFromBaseProduct(product: BaseProduct): UserProductFormValues {
  return {
    name: product.name,
    description: product.description ?? '',
    categoryId: product.categoryId,
    defaultUnit: product.defaultUnit,
    calories: product.calories,
    caloriesPer: product.caloriesPer,
  };
}

export function formValuesFromUserProduct(product: UserProduct): UserProductFormValues {
  return {
    name: product.name,
    description: product.description ?? '',
    categoryId: product.categoryId,
    defaultUnit: product.defaultUnit,
    calories: product.calories,
    caloriesPer: product.caloriesPer,
  };
}

function nullableText(value: string): string | null {
  return value === '' ? null : value;
}

export function buildCreateUserProductRequest(
  values: UserProductFormValues,
  baseProduct?: BaseProduct,
): CreateUserProductRequest {
  if (baseProduct === undefined) {
    return {
      name: values.name,
      description: nullableText(values.description),
      categoryId: values.categoryId,
      defaultUnit: values.defaultUnit,
      calories: values.calories,
      caloriesPer: values.caloriesPer,
    };
  }

  const baseValues = formValuesFromBaseProduct(baseProduct);
  const body: CreateUserProductRequest = { basedOnBaseId: baseProduct.id };
  if (values.name !== baseValues.name) {
    body.name = values.name;
  }
  if (values.description !== baseValues.description) {
    body.description = nullableText(values.description);
  }
  if (values.categoryId !== baseValues.categoryId) {
    body.categoryId = values.categoryId;
  }
  if (values.defaultUnit !== baseValues.defaultUnit) {
    body.defaultUnit = values.defaultUnit;
  }
  if (values.calories !== baseValues.calories) {
    body.calories = values.calories;
  }
  if (values.caloriesPer !== baseValues.caloriesPer) {
    body.caloriesPer = values.caloriesPer;
  }
  return body;
}

export function buildUpdateUserProductRequest(
  values: UserProductFormValues,
  original: UserProduct,
): UpdateUserProductRequest {
  const originalValues = formValuesFromUserProduct(original);
  const body: UpdateUserProductRequest = {};
  if (values.name !== originalValues.name) {
    body.name = values.name;
  }
  if (values.description !== originalValues.description) {
    body.description = nullableText(values.description);
  }
  if (values.categoryId !== originalValues.categoryId) {
    body.categoryId = values.categoryId;
  }
  if (values.defaultUnit !== originalValues.defaultUnit) {
    body.defaultUnit = values.defaultUnit;
  }
  if (values.calories !== originalValues.calories) {
    body.calories = values.calories;
  }
  if (values.caloriesPer !== originalValues.caloriesPer) {
    body.caloriesPer = values.caloriesPer;
  }
  return body;
}
