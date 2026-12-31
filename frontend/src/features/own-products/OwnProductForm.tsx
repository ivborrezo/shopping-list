import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useBlocker, useLocation, useNavigate, useParams } from 'react-router';
import { getCategoryById } from '../../api/catalog';
import { ApiError, describeError, type ErrorPresentation, type FieldError } from '../../api/errors';
import { useCategoryTranslation } from '../../api/useCategoryTranslation';
import { isUnauthenticated } from '../../api/session';
import type { BaseProduct, Category, UserProduct } from '../../api/types';
import { getCurrentLanguage } from '../../i18n';
import {
  buildCreateUserProductRequest,
  buildUpdateUserProductRequest,
  createUserProduct,
  formValuesFromBaseProduct,
  formValuesFromUserProduct,
  getUserProduct,
  updateUserProduct,
  type UserProductFormValues,
} from '../../api/userProducts';
import { useSession } from '../../app/session/useSession';
import { CategorySelector } from '../../components/CategorySelector';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  CALORIES_PER_UNITS,
  EMPTY_PRODUCT_FORM_VALUES,
  PRODUCT_NAME_MAX_LENGTH,
  PRODUCT_UNITS,
  createProductFormResolver,
  toProductFormValues,
  toUserProductFormValues,
  type ProductFormValues,
} from './productFormSchema';
import type { OwnProductsRouteState } from './useOwnProducts';

const DEFAULT_ORIGIN = '/productos/mis-productos';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readBaseProduct(state: unknown): BaseProduct | null {
  if (!isRecord(state) || !isRecord(state.baseProduct)) {
    return null;
  }
  const base = state.baseProduct;
  if (
    typeof base.id !== 'string' ||
    typeof base.name !== 'string' ||
    typeof base.defaultUnit !== 'string' ||
    typeof base.caloriesPer !== 'string' ||
    typeof base.categoryId !== 'string'
  ) {
    return null;
  }
  return {
    id: base.id,
    code: typeof base.code === 'string' ? base.code : '',
    categoryId: base.categoryId,
    defaultUnit: base.defaultUnit as BaseProduct['defaultUnit'],
    calories: typeof base.calories === 'number' ? base.calories : null,
    caloriesPer: base.caloriesPer as BaseProduct['caloriesPer'],
    isActive: base.isActive !== false,
    name: base.name,
    description: typeof base.description === 'string' ? base.description : null,
  };
}

function readOrigin(state: unknown): string {
  if (isRecord(state) && typeof state.from === 'string' && state.from.startsWith('/')) {
    return state.from;
  }
  return DEFAULT_ORIGIN;
}

function isAbortError(error: unknown): boolean {
  return isRecord(error) && error.name === 'AbortError';
}

function validationKeyForServerFieldError(fieldError: FieldError): string | null {
  switch (fieldError.field) {
    case 'name':
      return fieldError.code === 'Size' || fieldError.code === 'Length' || fieldError.code === 'Max'
        ? 'validation.name.maxLength'
        : 'validation.name.required';
    case 'categoryId':
      return 'validation.category.invalid';
    case 'defaultUnit':
      return 'validation.defaultUnit.required';
    case 'calories':
      return 'validation.calories.integer';
    case 'caloriesPer':
      return 'validation.caloriesPer.required';
    default:
      return null;
  }
}

interface ReadyState {
  values: ProductFormValues;
  category: Category | null;
  categoryUnavailableId: string | null;
  categoryLanguage: string;
  originalProduct: UserProduct | null;
  baseProduct: BaseProduct | null;
  origin: string;
}

type LoadState =
  { status: 'loading' } | { status: 'error'; error: unknown } | ({ status: 'ready' } & ReadyState);

function initialStateFromRoute(
  editId: string | null,
  routeBaseProduct: BaseProduct | null,
  origin: string,
): LoadState {
  if (editId !== null) {
    return { status: 'loading' };
  }
  if (routeBaseProduct !== null) {
    return { status: 'loading' };
  }
  return {
    status: 'ready',
    values: EMPTY_PRODUCT_FORM_VALUES,
    category: null,
    categoryUnavailableId: null,
    categoryLanguage: getCurrentLanguage(),
    originalProduct: null,
    baseProduct: null,
    origin,
  };
}

export function OwnProductForm({ productId }: { productId?: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const params = useParams<{ id?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { expireSession } = useSession();
  const editId = productId ?? params.id ?? null;
  const titleKey = editId !== null ? 'productForm.editTitle' : 'productForm.createTitle';
  const routeBaseProduct = useMemo(() => readBaseProduct(location.state), [location.state]);
  const origin = useMemo(() => readOrigin(location.state), [location.state]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>(() =>
    initialStateFromRoute(editId, routeBaseProduct, origin),
  );
  const retryLoad = () => {
    setState({ status: 'loading' });
    setAttempt((current) => current + 1);
  };
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const needsLoad = editId !== null || routeBaseProduct !== null;
    if (!needsLoad) {
      return;
    }
    const controller = new AbortController();
    let active = true;

    const load = async () => {
      try {
        let product: UserProduct | null = null;
        if (editId !== null) {
          product = await getUserProduct(editId, { signal: controller.signal });
        }
        const baseProduct = product === null ? routeBaseProduct : null;
        const values =
          product !== null
            ? toProductFormValues(formValuesFromUserProduct(product))
            : baseProduct !== null
              ? toProductFormValues(formValuesFromBaseProduct(baseProduct))
              : null;
        if (values === null) {
          if (active) {
            setState(initialStateFromRoute(editId, routeBaseProduct, origin));
          }
          return;
        }
        let category: Category | null = null;
        let categoryUnavailableId: string | null = null;
        const categoryLanguage = getCurrentLanguage();
        if (values.categoryId !== null) {
          try {
            category = await getCategoryById(values.categoryId, { signal: controller.signal });
          } catch (categoryError) {
            if (isAbortError(categoryError)) {
              return;
            }
            if (isUnauthenticated(categoryError)) {
              if (active) {
                expireSession();
              }
              return;
            }
            if (
              categoryError instanceof ApiError &&
              (categoryError.code === 'CATEGORY_NOT_FOUND' || categoryError.status === 404)
            ) {
              categoryUnavailableId = values.categoryId;
            } else {
              throw categoryError;
            }
          }
        }
        if (active) {
          setState({
            status: 'ready',
            values,
            category,
            categoryUnavailableId,
            categoryLanguage,
            originalProduct: product,
            baseProduct,
            origin,
          });
        }
      } catch (loadError) {
        if (!active || isAbortError(loadError)) {
          return;
        }
        if (isUnauthenticated(loadError)) {
          expireSession();
          return;
        }
        if (
          editId !== null &&
          loadError instanceof ApiError &&
          loadError.code === 'USER_PRODUCT_NOT_FOUND'
        ) {
          navigate('/productos/mis-productos', {
            replace: true,
            state: {
              notice: { messageKey: 'error.userProductNotFound' },
            } satisfies OwnProductsRouteState,
          });
          return;
        }
        setState({ status: 'error', error: loadError });
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, editId, expireSession, navigate, origin, routeBaseProduct]);

  useEffect(() => {
    if (state.status !== 'ready' || state.values.categoryId === null) {
      return;
    }
    if (state.categoryLanguage === language) {
      return;
    }
    const categoryId = state.values.categoryId;
    const controller = new AbortController();
    let active = true;

    const loadCategory = async () => {
      try {
        const category = await getCategoryById(categoryId, { signal: controller.signal });
        if (active) {
          setState((current) =>
            current.status === 'ready' && current.values.categoryId === categoryId
              ? { ...current, category, categoryUnavailableId: null, categoryLanguage: language }
              : current,
          );
        }
      } catch (categoryError) {
        if (!active || isAbortError(categoryError)) {
          return;
        }
        if (isUnauthenticated(categoryError)) {
          expireSession();
          return;
        }
        if (
          categoryError instanceof ApiError &&
          (categoryError.code === 'CATEGORY_NOT_FOUND' || categoryError.status === 404)
        ) {
          setState((current) =>
            current.status === 'ready' && current.values.categoryId === categoryId
              ? {
                  ...current,
                  category: null,
                  categoryUnavailableId: categoryId,
                  categoryLanguage: language,
                }
              : current,
          );
        }
      }
    };

    void loadCategory();
    return () => {
      active = false;
      controller.abort();
    };
  }, [expireSession, language, state]);

  if (state.status === 'loading') {
    return (
      <section className="flex flex-col gap-4">
        <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900">
          {t(titleKey)}
        </h1>
        <p role="status" aria-live="polite" className="text-slate-700">
          {t('common.loading')}
        </p>
        <button
          type="button"
          onClick={() => navigate(origin)}
          className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
        >
          {t('productForm.cancel')}
        </button>
      </section>
    );
  }

  if (state.status === 'error') {
    const presentation = describeError(state.error, 'error.generic');
    return (
      <section className="flex flex-col gap-4">
        <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900">
          {t(titleKey)}
        </h1>
        <div role="alert" className="flex flex-col gap-2 text-red-700">
          <p>{t(presentation.messageKey)}</p>
          {presentation.correlationId && (
            <p>{t('error.correlationId', { id: presentation.correlationId })}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={retryLoad}
            className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('common.retry')}
          </button>
          <button
            type="button"
            onClick={() => navigate(origin)}
            className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('productForm.cancel')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <ProductFormContent
      key={editId ?? 'new'}
      editMode={editId !== null}
      titleKey={titleKey}
      initialValues={state.values}
      initialCategory={state.category}
      initialCategoryUnavailableId={state.categoryUnavailableId}
      originalProduct={state.originalProduct}
      baseProduct={state.baseProduct}
      originPath={state.origin}
      onBaseProductInvalid={() =>
        setState((current) =>
          current.status === 'ready' ? { ...current, baseProduct: null } : current,
        )
      }
    />
  );
}

interface NavigationRequest {
  to: string;
  replace?: boolean;
  state?: OwnProductsRouteState;
}

interface ProductFormContentProps {
  editMode: boolean;
  titleKey: 'productForm.createTitle' | 'productForm.editTitle';
  initialValues: ProductFormValues;
  initialCategory: Category | null;
  initialCategoryUnavailableId: string | null;
  originalProduct: UserProduct | null;
  baseProduct: BaseProduct | null;
  originPath: string;
  onBaseProductInvalid: () => void;
}

function ProductFormContent({
  editMode,
  titleKey,
  initialValues,
  initialCategory,
  initialCategoryUnavailableId,
  originalProduct,
  baseProduct,
  originPath,
  onBaseProductInvalid,
}: ProductFormContentProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { expireSession } = useSession();
  const idPrefix = useId();
  const nameId = `${idPrefix}-name`;
  const nameErrorId = `${idPrefix}-name-error`;
  const descriptionId = `${idPrefix}-description`;
  const defaultUnitId = `${idPrefix}-default-unit`;
  const defaultUnitErrorId = `${idPrefix}-default-unit-error`;
  const caloriesId = `${idPrefix}-calories`;
  const caloriesErrorId = `${idPrefix}-calories-error`;
  const caloriesPerId = `${idPrefix}-calories-per`;
  const caloriesPerErrorId = `${idPrefix}-calories-per-error`;
  const formErrorId = `${idPrefix}-form-error`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [selectedCategoryOverride, setSelectedCategoryOverride] = useState<
    Category | null | undefined
  >(undefined);
  useCategoryTranslation(selectedCategoryOverride ?? null, setSelectedCategoryOverride);
  const selectedCategory =
    selectedCategoryOverride === undefined ? initialCategory : selectedCategoryOverride;
  const [categoryUnavailableId, setCategoryUnavailableId] = useState<string | null>(
    initialCategoryUnavailableId,
  );
  const [allowNavigation, setAllowNavigation] = useState(false);
  const [navigationRequest, setNavigationRequest] = useState<NavigationRequest | null>(null);
  const [formError, setFormError] = useState<ErrorPresentation | null>(null);

  const markCategoryUnavailable = (categoryId: string | null) => {
    setCategoryUnavailableId(categoryId);
  };

  const resolver = useMemo(
    () => createProductFormResolver((categoryId) => categoryUnavailableId === categoryId),
    [categoryUnavailableId],
  );

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    setFocus,
    trigger,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProductFormValues>({
    defaultValues: initialValues,
    resolver,
    mode: 'onTouched',
  });

  const blocker = useBlocker(!allowNavigation && isDirty);

  useEffect(() => {
    if (allowNavigation && navigationRequest !== null) {
      navigate(navigationRequest.to, {
        replace: navigationRequest.replace,
        state: navigationRequest.state,
      });
    }
  }, [allowNavigation, navigate, navigationRequest]);

  const goToOwnProducts = (state: OwnProductsRouteState, replace = false) => {
    setAllowNavigation(true);
    setNavigationRequest({ to: '/productos/mis-productos', replace, state });
  };

  const {
    ref: nameFieldRef,
    name: nameFieldName,
    onChange: onNameChange,
    onBlur: onNameBlur,
  } = register('name');
  const {
    ref: defaultUnitFieldRef,
    name: defaultUnitFieldName,
    onChange: onDefaultUnitChange,
    onBlur: onDefaultUnitBlur,
  } = register('defaultUnit');
  const {
    ref: caloriesFieldRef,
    name: caloriesFieldName,
    onChange: onCaloriesChange,
    onBlur: onCaloriesBlur,
  } = register('calories');
  const {
    ref: caloriesPerFieldRef,
    name: caloriesPerFieldName,
    onChange: onCaloriesPerChange,
    onBlur: onCaloriesPerBlur,
  } = register('caloriesPer');
  const nameErrorKey = errors.name?.message;
  const defaultUnitErrorKey = errors.defaultUnit?.message;
  const caloriesErrorKey = errors.calories?.message;
  const caloriesPerErrorKey = errors.caloriesPer?.message;
  const categoryErrorKey = errors.categoryId?.message;

  const applyFieldError = (field: keyof ProductFormValues, messageKey: string) => {
    setError(field, { type: 'server', message: messageKey });
    if (field !== 'categoryId') {
      setFocus(field);
    }
  };

  const handleSaveError = (error: unknown, values: UserProductFormValues) => {
    if (isUnauthenticated(error)) {
      setAllowNavigation(true);
      expireSession();
      return;
    }
    if (error instanceof ApiError) {
      switch (error.code) {
        case 'INVALID_BASE_PRODUCT':
          onBaseProductInvalid();
          setFormError({ messageKey: 'error.baseProductInvalid', correlationId: null });
          return;
        case 'CATEGORY_NOT_FOUND':
          if (values.categoryId !== null) {
            markCategoryUnavailable(values.categoryId);
          }
          return;
        case 'INVALID_CATEGORY':
          setError('categoryId', { type: 'server', message: 'validation.category.invalid' });
          return;
        case 'NAME_REQUIRED':
          applyFieldError('name', 'validation.name.required');
          return;
        case 'DEFAULT_UNIT_REQUIRED':
          applyFieldError('defaultUnit', 'validation.defaultUnit.required');
          return;
        case 'CALORIES_PER_REQUIRED':
          applyFieldError('caloriesPer', 'validation.caloriesPer.required');
          return;
        case 'USER_PRODUCT_NOT_FOUND':
          goToOwnProducts(
            {
              notice: { messageKey: 'error.userProductNotFound' },
              ...(originalProduct !== null ? { removedProductId: originalProduct.id } : {}),
            },
            true,
          );
          return;
        case 'VALIDATION_FAILED': {
          let mapped = false;
          let unmapped = false;
          for (const fieldError of error.fieldErrors) {
            const messageKey = validationKeyForServerFieldError(fieldError);
            const field = fieldError.field;
            if (
              messageKey !== null &&
              (field === 'name' ||
                field === 'categoryId' ||
                field === 'defaultUnit' ||
                field === 'calories' ||
                field === 'caloriesPer')
            ) {
              applyFieldError(field, messageKey);
              mapped = true;
            } else {
              unmapped = true;
            }
          }
          if (unmapped || !mapped) {
            setFormError({ messageKey: 'error.validation', correlationId: null });
          }
          return;
        }
        default:
          break;
      }
    }
    setFormError(describeError(error, 'productForm.saveError'));
  };

  const submit = handleSubmit(async (rawValues) => {
    setFormError(null);
    const values = toUserProductFormValues(rawValues);
    try {
      if (editMode && originalProduct !== null) {
        const body = buildUpdateUserProductRequest(values, originalProduct);
        const saved = await updateUserProduct(originalProduct.id, body);
        goToOwnProducts({ updatedProduct: saved });
        return;
      }
      const body = buildCreateUserProductRequest(values, baseProduct ?? undefined);
      const created = await createUserProduct(body);
      goToOwnProducts({
        createdProduct: { id: created.id, name: created.name },
      });
    } catch (error) {
      handleSaveError(error, values);
    }
  });

  const handleSubmitEvent = (event: FormEvent<HTMLFormElement>) => {
    void submit(event);
  };

  const confirmDiscard = () => {
    if (blocker.state === 'blocked') {
      blocker.proceed();
    }
  };

  const keepEditing = () => {
    if (blocker.state === 'blocked') {
      blocker.reset();
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900">
        {t(titleKey)}
      </h1>
      <form
        aria-label={t(titleKey)}
        noValidate
        onSubmit={handleSubmitEvent}
        className="flex flex-col gap-3 rounded border border-slate-200 bg-white p-4"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={nameId} className="text-sm font-medium text-slate-700">
            {t('productForm.name')}
          </label>
          <input
            id={nameId}
            type="text"
            autoFocus
            ref={nameFieldRef}
            name={nameFieldName}
            defaultValue={initialValues.name}
            onBlur={onNameBlur}
            onChange={(event) => {
              onNameChange(event);
              const value = event.target.value;
              if (
                value.length > PRODUCT_NAME_MAX_LENGTH ||
                nameErrorKey === 'validation.name.maxLength' ||
                errors.name?.type === 'server'
              ) {
                void trigger('name');
              }
            }}
            aria-invalid={nameErrorKey ? true : undefined}
            aria-describedby={nameErrorKey ? nameErrorId : undefined}
            className="rounded border border-slate-300 px-2 py-1 text-slate-900"
          />
          {nameErrorKey && (
            <p id={nameErrorId} role="alert" className="text-sm text-red-700">
              {t(nameErrorKey)}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={descriptionId} className="text-sm font-medium text-slate-700">
            {t('productForm.description')}
          </label>
          <textarea
            id={descriptionId}
            rows={3}
            {...register('description')}
            className="rounded border border-slate-300 px-2 py-1 text-slate-900"
          />
        </div>

        <div className="flex flex-col gap-1">
          <Controller
            name="categoryId"
            control={control}
            render={({ field }) => (
              <CategorySelector
                value={selectedCategory}
                label={t('productForm.category')}
                localOptionLabel={t('productForm.categoryNone')}
                errorMessage={categoryErrorKey ? t(categoryErrorKey) : null}
                noticeMessage={
                  !categoryErrorKey &&
                  categoryUnavailableId !== null &&
                  field.value === categoryUnavailableId
                    ? t('productForm.categoryUnavailable')
                    : null
                }
                onChange={(nextCategory) => {
                  field.onChange(nextCategory?.id ?? null);
                  setSelectedCategoryOverride(
                    nextCategory !== null &&
                      initialCategory !== null &&
                      nextCategory.id === initialCategory.id
                      ? undefined
                      : nextCategory,
                  );
                  clearErrors('categoryId');
                  if (categoryUnavailableId !== null) {
                    markCategoryUnavailable(null);
                  }
                }}
              />
            )}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={defaultUnitId} className="text-sm font-medium text-slate-700">
            {t('productForm.defaultUnit')}
          </label>
          <select
            id={defaultUnitId}
            ref={defaultUnitFieldRef}
            name={defaultUnitFieldName}
            defaultValue={initialValues.defaultUnit}
            onBlur={onDefaultUnitBlur}
            onChange={(event) => {
              onDefaultUnitChange(event);
              if (errors.defaultUnit?.type === 'server') {
                void trigger('defaultUnit');
              }
            }}
            aria-invalid={defaultUnitErrorKey ? true : undefined}
            aria-describedby={defaultUnitErrorKey ? defaultUnitErrorId : undefined}
            className="w-fit rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
          >
            <option value="">—</option>
            {PRODUCT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`unit.${unit}`)}
              </option>
            ))}
          </select>
          {defaultUnitErrorKey && (
            <p id={defaultUnitErrorId} role="alert" className="text-sm text-red-700">
              {t(defaultUnitErrorKey)}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={caloriesId} className="text-sm font-medium text-slate-700">
            {t('productForm.calories')}
          </label>
          <input
            id={caloriesId}
            type="text"
            inputMode="numeric"
            ref={caloriesFieldRef}
            name={caloriesFieldName}
            defaultValue={initialValues.calories}
            onBlur={onCaloriesBlur}
            onChange={(event) => {
              onCaloriesChange(event);
              if (errors.calories?.type === 'server') {
                void trigger('calories');
              }
            }}
            aria-invalid={caloriesErrorKey ? true : undefined}
            aria-describedby={caloriesErrorKey ? caloriesErrorId : undefined}
            className="rounded border border-slate-300 px-2 py-1 text-slate-900"
          />
          {caloriesErrorKey && (
            <p id={caloriesErrorId} role="alert" className="text-sm text-red-700">
              {t(caloriesErrorKey)}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={caloriesPerId} className="text-sm font-medium text-slate-700">
            {t('productForm.caloriesPer')}
          </label>
          <select
            id={caloriesPerId}
            ref={caloriesPerFieldRef}
            name={caloriesPerFieldName}
            defaultValue={initialValues.caloriesPer}
            onBlur={onCaloriesPerBlur}
            onChange={(event) => {
              onCaloriesPerChange(event);
              if (errors.caloriesPer?.type === 'server') {
                void trigger('caloriesPer');
              }
            }}
            aria-invalid={caloriesPerErrorKey ? true : undefined}
            aria-describedby={caloriesPerErrorKey ? caloriesPerErrorId : undefined}
            className="w-fit rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
          >
            <option value="">—</option>
            {CALORIES_PER_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`unit.${unit}`)}
              </option>
            ))}
          </select>
          {caloriesPerErrorKey && (
            <p id={caloriesPerErrorId} role="alert" className="text-sm text-red-700">
              {t(caloriesPerErrorKey)}
            </p>
          )}
        </div>

        {formError && (
          <div id={formErrorId} role="alert" className="text-sm text-red-700">
            <p>{t(formError.messageKey)}</p>
            {formError.correlationId && (
              <p className="mt-1">{t('error.correlationId', { id: formError.correlationId })}</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting || undefined}
            className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white"
          >
            {t('productForm.save')}
          </button>
          <button
            type="button"
            onClick={() => navigate(originPath)}
            disabled={isSubmitting}
            className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('productForm.cancel')}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title={t('productForm.discard.title')}
        body={t('productForm.discard.body')}
        confirmLabel={t('productForm.discard.confirm')}
        cancelLabel={t('productForm.discard.keep')}
        fallbackFocusRef={titleRef}
        onConfirm={confirmDiscard}
        onCancel={keepEditing}
      />
    </section>
  );
}
