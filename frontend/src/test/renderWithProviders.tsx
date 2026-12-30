import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router';
import { AppProviders } from '../app/App';
import { routes } from '../app/router';

export interface RenderWithProvidersOptions {
  initialEntries?: InitialEntry[];
}

export function renderWithProviders({ initialEntries = ['/'] }: RenderWithProvidersOptions = {}) {
  const router = createMemoryRouter(routes, { initialEntries });
  const result = render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...result, router };
}
