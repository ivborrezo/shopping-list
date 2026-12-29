import { useEffect } from 'react';
import { useNavigate, type RouteObject } from 'react-router';
import { WelcomeScreen } from '../features/session/WelcomeScreen';
import { SessionGuard } from '../features/session/SessionGuard';
import { RouteNotFound } from '../features/session/RouteNotFound';
import { consumeReturnTo } from '../features/session/returnTo';
import { ListsPage } from '../features/lists/ListsPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { useSession } from './session/useSession';
import { AppShell } from './AppShell';

function HomeRoute() {
  const { status } = useSession();
  const navigate = useNavigate();

  useEffect(() => {
    if (status === 'authenticated') {
      const returnTo = consumeReturnTo();
      navigate(returnTo && returnTo !== '/' ? returnTo : '/listas', { replace: true });
    }
  }, [status, navigate]);

  if (status === 'authenticated') {
    return null;
  }
  return <WelcomeScreen />;
}

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <HomeRoute /> },
      {
        path: '/listas',
        element: (
          <SessionGuard>
            <ListsPage />
          </SessionGuard>
        ),
      },
      {
        path: '/productos/catalogo',
        element: (
          <SessionGuard>
            <CatalogPage />
          </SessionGuard>
        ),
      },
      { path: '*', element: <RouteNotFound /> },
    ],
  },
];
