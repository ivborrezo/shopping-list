import { useMemo, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createBrowserRouter } from 'react-router';
import i18n from '../i18n';
import { LayoutProvider } from './layout/LayoutProvider';
import { SessionProvider } from './session/SessionProvider';
import { routes } from './router';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <SessionProvider>
        <LayoutProvider>{children}</LayoutProvider>
      </SessionProvider>
    </I18nextProvider>
  );
}

export function App() {
  const router = useMemo(() => createBrowserRouter(routes), []);

  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
