import { useCallback } from 'react';
import { ApiError, errorMessageKey, showsCorrelationId, type FieldError } from '../../api/errors';
import {
  createList as requestCreateList,
  deleteList as requestDeleteList,
  getLists,
  renameList as requestRenameList,
} from '../../api/lists';
import type { ShoppingListSummary } from '../../api/types';
import { usePagedList } from '../../api/usePagedList';

export interface ListErrorPresentation {
  messageKey: string;
  correlationId: string | null;
}

export function describeListError(error: unknown, fallbackKey: string): ListErrorPresentation {
  if (!(error instanceof ApiError)) {
    return { messageKey: fallbackKey, correlationId: null };
  }
  return {
    messageKey: errorMessageKey(error),
    correlationId: showsCorrelationId(error) ? error.correlationId : null,
  };
}

export function validationKeyForFieldError(fieldError: FieldError): string | null {
  if (fieldError.field !== 'name') {
    return null;
  }
  switch (fieldError.code) {
    case 'NotBlank':
    case 'NotEmpty':
    case 'NotNull':
      return 'validation.listName.required';
    case 'Size':
    case 'Length':
    case 'Max':
      return 'validation.listName.maxLength';
    default:
      return 'error.validation';
  }
}

export function useLists() {
  const paged = usePagedList<ShoppingListSummary>({ fetchPage: getLists });
  const { reload } = paged;

  const create = useCallback(
    async (name: string) => {
      await requestCreateList(name);
      reload();
    },
    [reload],
  );

  const rename = useCallback(
    async (id: string, name: string) => {
      await requestRenameList(id, name);
      reload();
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string) => {
      await requestDeleteList(id);
      reload();
    },
    [reload],
  );

  return {
    ...paged,
    lists: paged.items,
    createList: create,
    renameList: rename,
    deleteList: remove,
  };
}
