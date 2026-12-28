import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, type RouteObject } from 'react-router';
import { WelcomeScreen } from '../features/session/WelcomeScreen';
import { SessionGuard } from '../features/session/SessionGuard';
import { RouteNotFound } from '../features/session/RouteNotFound';
import { consumeReturnTo } from '../features/session/returnTo';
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

function ListsPlaceholder() {
  const { t } = useTranslation();
  return <h1 className="text-2xl font-semibold text-slate-900">{t('lists.title')}</h1>;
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
            <ListsPlaceholder />
          </SessionGuard>
        ),
      },
      { path: '*', element: <RouteNotFound /> },
    ],
  },
];
