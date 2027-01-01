import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { useSession } from '../../app/session/useSession';
import { SessionCheckError } from '../../components/SessionCheckError';
import { rememberReturnTo } from './returnTo';

export function SessionGuard({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { status, allowReturnTo } = useSession();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (status === 'guest') {
      if (allowReturnTo) {
        rememberReturnTo(`${location.pathname}${location.search}${location.hash}`);
      }
      navigate('/', { replace: true });
    } else if (status === 'expired') {
      navigate('/', { replace: true });
    }
  }, [status, allowReturnTo, location.pathname, location.search, location.hash, navigate]);

  if (status === 'loading') {
    return (
      <p role="status" className="p-6 text-slate-700">
        {t('common.loading')}
      </p>
    );
  }

  if (status === 'unchecked') {
    return (
      <div className="p-6">
        <SessionCheckError />
      </div>
    );
  }

  if (status === 'authenticated') {
    return <>{children}</>;
  }

  return null;
}
