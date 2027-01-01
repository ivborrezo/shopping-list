import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { SessionCheckError } from '../../components/SessionCheckError';
import { useSession } from '../../app/session/useSession';

export function RouteNotFound() {
  const { t } = useTranslation();
  const { status } = useSession();
  const target = status === 'authenticated' ? '/listas' : '/';

  return (
    <section role="alert" className="flex flex-col items-center gap-4 p-6 text-center">
      {status === 'unchecked' && <SessionCheckError />}
      <p className="text-lg font-medium text-slate-900">{t('error.routeNotFound')}</p>
      <Link to={target} className="font-medium text-slate-900 underline">
        {t('error.routeNotFound.action')}
      </Link>
    </section>
  );
}
