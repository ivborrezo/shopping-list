import type { ListPage } from './types';

export const DEFAULT_PAGE_SIZE = 20;

export type PaginationMetadata = Pick<ListPage, 'page' | 'size' | 'totalElements'>;

export function hasMorePages({ page, size, totalElements }: PaginationMetadata): boolean {
  return (page + 1) * size < totalElements;
}
