import { useId, useState } from 'react';
import { useForm, type FieldErrors, type Resolver } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ApiError } from '../../api/errors';
import { isUnauthenticated } from '../../api/session';
import {
  describeListError,
  validationKeyForFieldError,
  type ListErrorPresentation,
} from './useLists';

export const LIST_NAME_MAX_LENGTH = 128;

const LIST_NAME_REQUIRED_KEY = 'validation.listName.required';

const LIST_NAME_MAX_LENGTH_KEY = 'validation.listName.maxLength';

const listNameSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, { message: LIST_NAME_REQUIRED_KEY })
    .refine((value) => value.length <= LIST_NAME_MAX_LENGTH, {
      message: LIST_NAME_MAX_LENGTH_KEY,
    }),
});

interface ListNameValues {
  name: string;
}

const listNameResolver: Resolver<ListNameValues> = (values) => {
  const result = listNameSchema.safeParse(values);
  if (result.success) {
    return { values: result.data, errors: {} };
  }
  const errors: FieldErrors<ListNameValues> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (field === 'name' && !errors.name) {
      errors.name = { type: issue.code, message: issue.message };
    }
  }
  return { values: {}, errors };
};

export interface ListNameFormProps {
  titleKey: 'lists.new' | 'lists.rename';
  initialName?: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel: () => void;
}

export function ListNameForm({
  titleKey,
  initialName = '',
  onSubmit,
  onCancel,
}: ListNameFormProps) {
  const { t } = useTranslation();
  const inputId = useId();
  const errorId = useId();
  const formErrorId = useId();
  const [formError, setFormError] = useState<ListErrorPresentation | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<ListNameValues>({
    defaultValues: { name: initialName },
    resolver: listNameResolver,
    mode: 'onTouched',
  });

  const { ref, name, onChange, onBlur } = register('name');
  const nameError = errors.name?.message;

  const applyServerError = (error: unknown) => {
    if (isUnauthenticated(error)) {
      return;
    }
    if (
      error instanceof ApiError &&
      error.code === 'VALIDATION_FAILED' &&
      error.fieldErrors.length > 0
    ) {
      for (const fieldError of error.fieldErrors) {
        const key = validationKeyForFieldError(fieldError);
        if (key) {
          setError('name', { type: 'server', message: key });
          return;
        }
      }
    }
    setFormError(
      describeListError(
        error,
        titleKey === 'lists.new' ? 'lists.createError' : 'lists.renameError',
      ),
    );
  };

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await onSubmit(values.name);
    } catch (error) {
      applyServerError(error);
    }
  });

  return (
    <form
      aria-label={t(titleKey)}
      onSubmit={(event) => {
        void submit(event);
      }}
      noValidate
      className="flex flex-col gap-3 rounded border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-sm font-medium text-slate-700">
          {t('lists.nameLabel')}
        </label>
        <input
          id={inputId}
          type="text"
          autoFocus
          ref={ref}
          name={name}
          defaultValue={initialName}
          onBlur={onBlur}
          onChange={(event) => {
            onChange(event);
            const value = event.target.value;
            if (
              value.length > LIST_NAME_MAX_LENGTH ||
              errors.name?.message === LIST_NAME_MAX_LENGTH_KEY ||
              errors.name?.type === 'server'
            ) {
              void trigger('name');
            }
          }}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? errorId : undefined}
          className="rounded border border-slate-300 px-2 py-1 text-slate-900"
        />
        {nameError && (
          <p id={errorId} role="alert" className="text-sm text-red-700">
            {t(nameError)}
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
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white"
        >
          {t('lists.save')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
        >
          {t('lists.cancel')}
        </button>
      </div>
    </form>
  );
}
