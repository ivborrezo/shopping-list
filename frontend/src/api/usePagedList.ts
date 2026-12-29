import { useCallback, useEffect, useReducer, useRef } from 'react';
import { DEFAULT_PAGE_SIZE, hasMorePages } from './pagination';

export interface PagedPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
}

export interface FetchPageParams {
  page: number;
  size: number;
  signal: AbortSignal;
}

export type FetchPage<T> = (params: FetchPageParams) => Promise<PagedPage<T>>;

export interface UsePagedListOptions<T> {
  fetchPage: FetchPage<T>;
  pageSize?: number;
  resetKey?: unknown;
  enabled?: boolean;
}

export interface UsePagedListResult<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: unknown;
  reload: () => void;
  loadNextPage: () => void;
}

interface PagedListState<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  loading: boolean;
  loadingMore: boolean;
  error: unknown;
}

type PagedListAction<T> =
  | { type: 'start'; size: number }
  | { type: 'pageLoaded'; response: PagedPage<T>; append: boolean }
  | { type: 'loadMoreStarted' }
  | { type: 'failed'; error: unknown };

function createInitialState<T>(pageSize: number): PagedListState<T> {
  return {
    items: [],
    page: 0,
    size: pageSize,
    totalElements: 0,
    loading: true,
    loadingMore: false,
    error: null,
  };
}

function pagedListReducer<T>(
  state: PagedListState<T>,
  action: PagedListAction<T>,
): PagedListState<T> {
  switch (action.type) {
    case 'start':
      return {
        items: [],
        page: 0,
        size: action.size,
        totalElements: 0,
        loading: true,
        loadingMore: false,
        error: null,
      };
    case 'loadMoreStarted':
      return { ...state, loadingMore: true, error: null };
    case 'pageLoaded':
      return {
        items: action.append
          ? [...state.items, ...action.response.content]
          : action.response.content,
        page: action.response.page,
        size: action.response.size,
        totalElements: action.response.totalElements,
        loading: false,
        loadingMore: false,
        error: null,
      };
    case 'failed':
      return { ...state, loading: false, loadingMore: false, error: action.error };
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export function usePagedList<T>({
  fetchPage,
  pageSize = DEFAULT_PAGE_SIZE,
  resetKey,
  enabled = true,
}: UsePagedListOptions<T>): UsePagedListResult<T> {
  const [state, dispatch] = useReducer(pagedListReducer<T>, pageSize, createInitialState<T>);
  const fetchPageRef = useRef(fetchPage);
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    fetchPageRef.current = fetchPage;
  }, [fetchPage]);

  const loadPage = useCallback(
    (targetPage: number, append: boolean) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const requestId = ++requestIdRef.current;
      fetchPageRef
        .current({ page: targetPage, size: pageSize, signal: controller.signal })
        .then((response) => {
          if (requestId !== requestIdRef.current) {
            return;
          }
          dispatch({ type: 'pageLoaded', response, append });
        })
        .catch((error: unknown) => {
          if (requestId !== requestIdRef.current || isAbortError(error)) {
            return;
          }
          dispatch({ type: 'failed', error });
        });
    },
    [pageSize],
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }
    dispatch({ type: 'start', size: pageSize });
    loadPage(0, false);
    return () => {
      requestIdRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [enabled, loadPage, pageSize, resetKey]);

  const reload = useCallback(() => {
    dispatch({ type: 'start', size: pageSize });
    loadPage(0, false);
  }, [loadPage, pageSize]);

  const loadNextPage = useCallback(() => {
    if (state.loading || state.loadingMore || !hasMorePages(state)) {
      return;
    }
    dispatch({ type: 'loadMoreStarted' });
    loadPage(state.page + 1, true);
  }, [loadPage, state]);

  return {
    items: state.items,
    page: state.page,
    size: state.size,
    totalElements: state.totalElements,
    loading: state.loading,
    loadingMore: state.loadingMore,
    hasMore: hasMorePages(state),
    error: state.error,
    reload,
    loadNextPage,
  };
}
