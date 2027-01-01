import { useTranslation } from 'react-i18next';
import { useSession } from '../app/session/useSession';

export function SessionCheckError() {
  const { t } = useTranslation();
  const { retrySessionCheck } = useSession();

  return (
    <div role="alert" className="flex flex-col items-center gap-2 text-center">
      <p className="text-slate-700">{t('shell.sessionCheck.error')}</p>
      <button
        type="button"
        onClick={retrySessionCheck}
        className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
      >
        {t('shell.sessionCheck.retry')}
      </button>
    </div>
  );
}
