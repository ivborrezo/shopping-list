import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePagedList, type FetchPageParams } from './usePagedList';

describe('usePagedList', () => {
  it('no pide páginas deshabilitado y carga la primera al pasar a habilitado', async () => {
    const fetchPage = vi.fn(async ({ page, size }: FetchPageParams) => ({
      content: ['producto'],
      page,
      size,
      totalElements: 1,
    }));

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => usePagedList<string>({ fetchPage, enabled }),
      { initialProps: { enabled: false } },
    );

    expect(fetchPage).not.toHaveBeenCalled();
    expect(result.current.items).toEqual([]);

    rerender({ enabled: true });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith(
      expect.objectContaining({ page: 0, size: 20, signal: expect.any(AbortSignal) }),
    );
    expect(result.current.items).toEqual(['producto']);
  });
});
