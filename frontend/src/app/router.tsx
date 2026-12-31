import { useEffect } from 'react';
import { Navigate, Outlet, useNavigate, type RouteObject } from 'react-router';
import { WelcomeScreen } from '../features/session/WelcomeScreen';
import { SessionGuard } from '../features/session/SessionGuard';
import { RouteNotFound } from '../features/session/RouteNotFound';
import { consumeReturnTo } from '../features/session/returnTo';
import { ListsPage } from '../features/lists/ListsPage';
import { ListDetailPage } from '../features/lists/ListDetailPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { OwnProductForm } from '../features/own-products/OwnProductForm';
import { OwnProductsLayout } from '../features/own-products/OwnProductsLayout';
import { OwnProductsPage } from '../features/own-products/OwnProductsPage';
import { useSession } from './session/useSession';
import { AppShell, ProductsViewSwitch } from './AppShell';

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

function ProductsLayout() {
  return (
    <SessionGuard>
      <div className="flex flex-col">
        <ProductsViewSwitch />
        <Outlet />
      </div>
    </SessionGuard>
  );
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
        path: '/listas/:id',
        element: (
          <SessionGuard>
            <ListDetailPage />
          </SessionGuard>
        ),
      },
      {
        path: '/productos',
        element: <ProductsLayout />,
        children: [
          { index: true, element: <Navigate to="/productos/catalogo" replace /> },
          { path: 'catalogo', element: <CatalogPage /> },
          {
            path: 'mis-productos',
            element: (
              <OwnProductsLayout>
                <Outlet />
              </OwnProductsLayout>
            ),
            children: [
              { index: true, element: <OwnProductsPage /> },
              { path: 'nuevo', element: <OwnProductForm /> },
              { path: ':id', element: <OwnProductForm /> },
            ],
          },
        ],
      },
      { path: '*', element: <RouteNotFound /> },
    ],
  },
];
