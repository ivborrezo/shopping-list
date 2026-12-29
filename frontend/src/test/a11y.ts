import axe from 'axe-core';
import { expect } from 'vitest';

const DISABLED_RULES = {
  'color-contrast': { enabled: false },
};

export async function expectNoAccessibilityViolations(container: Element): Promise<void> {
  const results = await axe.run(container, { rules: DISABLED_RULES });
  expect(results.violations).toEqual([]);
}
