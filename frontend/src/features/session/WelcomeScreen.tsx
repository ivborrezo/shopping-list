import { useTranslation } from 'react-i18next';
import { loginUrl } from '../../api/session';
import { useSession } from '../../app/session/useSession';
import { SessionCheckError } from '../../components/SessionCheckError';

function goToLogin(): void {
  window.location.assign(loginUrl());
}

export function WelcomeScreen() {
  const { t } = useTranslation();
  const { status } = useSession();

  if (status === 'loading') {
    return (
      <section className="flex flex-col items-center gap-4 p-6 text-center">
        <p role="status" className="text-slate-700">
          {t('common.loading')}
        </p>
      </section>
    );
  }

  if (status === 'expired') {
    return (
      <section role="alert" className="flex flex-col items-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-semibold text-slate-900">{t('shell.sessionExpired.title')}</h1>
        <p className="max-w-md text-slate-700">{t('shell.sessionExpired.body')}</p>
        <button
          type="button"
          onClick={goToLogin}
          className="rounded bg-slate-900 px-4 py-2 font-medium text-white"
        >
          {t('shell.sessionExpired.action')}
        </button>
      </section>
    );
  }

  return (
    <section className="flex flex-col items-center gap-4 p-6 text-center">
      {status === 'unchecked' && <SessionCheckError />}
      <h1 className="text-3xl font-semibold text-slate-900">ShoppingList</h1>
      <p className="max-w-md text-slate-700">{t('welcome.invitation')}</p>
      <button
        type="button"
        onClick={goToLogin}
        className="rounded bg-slate-900 px-4 py-2 font-medium text-white"
      >
        {t('welcome.login')}
      </button>
    </section>
  );
}
