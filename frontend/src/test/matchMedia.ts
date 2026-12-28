import { vi } from 'vitest';

export function stubMatchMedia(matches: boolean): void {
  const mediaQuery = {
    matches,
    media: '(min-width: 1024px)',
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => mediaQuery),
  );
}
