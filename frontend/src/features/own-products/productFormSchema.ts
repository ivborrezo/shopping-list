import type { FieldErrors, Resolver } from 'react-hook-form';
import { z } from 'zod';
import type { CaloriesPer, ProductUnit } from '../../api/types';
import type { UserProductFormValues } from '../../api/userProducts';

export const PRODUCT_NAME_MAX_LENGTH = 128;

export const PRODUCT_UNITS: readonly ProductUnit[] = ['KG', 'G', 'L', 'ML', 'UNIT', 'DOZEN'];

export const CALORIES_PER_UNITS: readonly CaloriesPer[] = ['G', 'ML', 'UNIT'];

export interface ProductFormValues {
  name: string;
  description: string;
  categoryId: string | null;
  defaultUnit: ProductUnit | '';
  calories: string;
  caloriesPer: CaloriesPer | '';
}

export const EMPTY_PRODUCT_FORM_VALUES: ProductFormValues = {
  name: '',
  description: '',
  categoryId: null,
  defaultUnit: '',
  calories: '',
  caloriesPer: '',
};

function isProductUnit(value: string): value is ProductUnit {
  return (PRODUCT_UNITS as readonly string[]).includes(value);
}

function isCaloriesPer(value: string): value is CaloriesPer {
  return (CALORIES_PER_UNITS as readonly string[]).includes(value);
}

export const productFormSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, { message: 'validation.name.required' })
    .refine((value) => value.length <= PRODUCT_NAME_MAX_LENGTH, {
      message: 'validation.name.maxLength',
    }),
  description: z.string(),
  categoryId: z.string().nullable(),
  defaultUnit: z.string().refine(isProductUnit, { message: 'validation.defaultUnit.required' }),
  calories: z.string().refine((value) => value.trim() === '' || /^-?\d+$/.test(value.trim()), {
    message: 'validation.calories.integer',
  }),
  caloriesPer: z.string().refine(isCaloriesPer, { message: 'validation.caloriesPer.required' }),
});

export function toProductFormValues(values: UserProductFormValues): ProductFormValues {
  return {
    name: values.name,
    description: values.description,
    categoryId: values.categoryId,
    defaultUnit: values.defaultUnit,
    calories: values.calories === null ? '' : String(values.calories),
    caloriesPer: values.caloriesPer,
  };
}

export function toUserProductFormValues(values: ProductFormValues): UserProductFormValues {
  const trimmedCalories = values.calories.trim();
  return {
    name: values.name,
    description: values.description,
    categoryId: values.categoryId,
    defaultUnit: values.defaultUnit as ProductUnit,
    calories: trimmedCalories === '' ? null : Number.parseInt(trimmedCalories, 10),
    caloriesPer: values.caloriesPer as CaloriesPer,
  };
}

export function createProductFormResolver(
  isCategoryUnavailable: (categoryId: string) => boolean,
): Resolver<ProductFormValues> {
  return (values) => {
    const result = productFormSchema.safeParse(values);
    const errors: FieldErrors<ProductFormValues> = {};
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && Object.hasOwn(values, field) && !(field in errors)) {
          (errors as Record<string, { type: string; message: string }>)[field] = {
            type: issue.code,
            message: issue.message,
          };
        }
      }
    }
    if (
      !errors.categoryId &&
      values.categoryId !== null &&
      isCategoryUnavailable(values.categoryId)
    ) {
      errors.categoryId = { type: 'custom', message: 'validation.category.invalid' };
    }
    if (Object.keys(errors).length > 0 || !result.success) {
      return { values: {}, errors };
    }
    return { values: result.data as ProductFormValues, errors: {} };
  };
}
