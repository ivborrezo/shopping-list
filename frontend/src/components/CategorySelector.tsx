import { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { getCategories } from '../api/catalog';
import { describeError } from '../api/errors';
import { isUnauthenticated } from '../api/session';
import type { Category } from '../api/types';
import { usePagedList } from '../api/usePagedList';
import { SessionContext } from '../app/session/SessionProvider';

export interface CategorySelectorProps {
  value: Category | null;
  onChange: (category: Category | null) => void;
  localOptionLabel: string;
  label?: string;
  disabled?: boolean;
  disabledHint?: string;
  errorMessage?: string | null;
  noticeMessage?: string | null;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  );
}

interface CategoryDialogContentProps {
  value: Category | null;
  onChange: (category: Category | null) => void;
  localOptionLabel: string;
  label: string;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}

function CategoryDialogContent({
  value,
  onChange,
  localOptionLabel,
  label,
  onClose,
  triggerRef,
}: CategoryDialogContentProps) {
  const { t, i18n } = useTranslation();
  const session = useContext(SessionContext);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const localOptionRef = useRef<HTMLInputElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const retryButtonRef = useRef<HTMLButtonElement>(null);
  const loadMoreIntentRef = useRef(false);
  const wasLoadingMoreRef = useRef(false);
  const groupName = useId();
  const language = i18n.resolvedLanguage ?? i18n.language;

  const { items, loading, loadingMore, hasMore, error, reload, loadNextPage } =
    usePagedList<Category>({
      fetchPage: getCategories,
      resetKey: language,
    });

  const expireSession = session?.expireSession;

  useEffect(() => {
    if (error !== null && isUnauthenticated(error)) {
      expireSession?.();
    }
  }, [error, expireSession]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = triggerRef.current;
    if (!dialog) {
      return;
    }
    if (typeof dialog.showModal === 'function') {
      try {
        if (!dialog.open) {
          dialog.showModal();
        }
      } catch {
        dialog.setAttribute('open', '');
      }
    } else {
      dialog.setAttribute('open', '');
    }
    localOptionRef.current?.focus();
    return () => {
      if (trigger?.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [triggerRef]);

  useEffect(() => {
    const wasLoading = wasLoadingMoreRef.current;
    wasLoadingMoreRef.current = loadingMore;
    if (!wasLoading || loadingMore || !loadMoreIntentRef.current) {
      return;
    }
    loadMoreIntentRef.current = false;
    if (error !== null) {
      retryButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    if (hasMore) {
      moreButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    const options = dialogRef.current?.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    options?.[options.length - 1]?.focus({ preventScroll: true });
  }, [loadingMore, hasMore, error]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    const focusable = getFocusableElements(dialog);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const selectOption = (category: Category | null) => {
    onChange(category);
    onClose();
  };

  const handleLoadMore = () => {
    if (loadingMore || !hasMore) {
      return;
    }
    loadMoreIntentRef.current = true;
    loadNextPage();
  };

  const handleRetry = () => {
    if (items.length === 0) {
      reload();
      localOptionRef.current?.focus({ preventScroll: true });
      return;
    }
    loadMoreIntentRef.current = true;
    loadNextPage();
  };

  const errorPresentation =
    error !== null && !isUnauthenticated(error)
      ? describeError(error, 'filter.categoryError')
      : null;

  const selectedOutside = value !== null && !items.some((category) => category.id === value.id);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={handleKeyDown}
      className="m-auto w-full max-w-sm rounded-lg border border-slate-200 bg-white p-4 shadow-xl"
    >
      <div className="flex flex-col gap-3">
        <div
          role="radiogroup"
          aria-label={label}
          aria-live="polite"
          aria-relevant="additions"
          className="flex max-h-80 flex-col gap-2 overflow-y-auto"
        >
          <label className="flex items-center gap-2 text-slate-900">
            <input
              ref={localOptionRef}
              type="radio"
              name={groupName}
              checked={value === null}
              onChange={() => selectOption(null)}
              onClick={() => {
                if (value === null) {
                  selectOption(null);
                }
              }}
            />
            <span>{localOptionLabel}</span>
          </label>
          {selectedOutside && value !== null && (
            <label className="flex items-center gap-2 text-slate-900">
              <input
                type="radio"
                name={groupName}
                checked
                onChange={() => selectOption(value)}
                onClick={() => selectOption(value)}
              />
              <span>{value.name}</span>
            </label>
          )}
          {items.map((category) => (
            <label key={category.id} className="flex items-center gap-2 text-slate-900">
              <input
                type="radio"
                name={groupName}
                checked={value?.id === category.id}
                onChange={() => selectOption(category)}
              />
              <span>{category.name}</span>
            </label>
          ))}
        </div>

        {loading && (
          <p role="status" aria-live="polite" className="text-sm text-slate-700">
            {t('filter.categoryLoading')}
          </p>
        )}
        {loadingMore && (
          <p role="status" aria-live="polite" className="text-sm text-slate-700">
            {t('filter.categoryLoading')}
          </p>
        )}
        {errorPresentation !== null && !loading && (
          <div role="alert" className="flex flex-col gap-2 text-sm text-red-700">
            <p>{t(errorPresentation.messageKey)}</p>
            {errorPresentation.correlationId && (
              <p>{t('error.correlationId', { id: errorPresentation.correlationId })}</p>
            )}
            <button
              ref={retryButtonRef}
              type="button"
              onClick={handleRetry}
              className="w-fit rounded border border-slate-300 px-3 py-1 text-slate-900"
            >
              {t('common.retry')}
            </button>
          </div>
        )}
        {hasMore && !loading && error === null && (
          <button
            ref={moreButtonRef}
            type="button"
            aria-disabled={loadingMore || undefined}
            onClick={handleLoadMore}
            className="w-fit rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('filter.categoryMore')}
          </button>
        )}
      </div>
    </dialog>
  );
}

export function CategorySelector({
  value,
  onChange,
  localOptionLabel,
  label,
  disabled = false,
  disabledHint,
  errorMessage,
  noticeMessage,
}: CategorySelectorProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const errorId = useId();
  const noticeId = useId();
  const resolvedLabel = label ?? t('filter.categoryLabel');

  const closeDialog = useCallback(() => {
    setOpen(false);
  }, []);

  const buttonLabel = value ? `${resolvedLabel}: ${value.name}` : resolvedLabel;

  const hint = disabled ? disabledHint : undefined;
  const visibleNoticeMessage = errorMessage ? null : noticeMessage;
  const describedBy = [
    hint ? hintId : null,
    errorMessage ? errorId : null,
    visibleNoticeMessage ? noticeId : null,
  ]
    .filter((id): id is string => id !== null)
    .join(' ');

  return (
    <div className="flex flex-col gap-1">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        aria-invalid={errorMessage || visibleNoticeMessage ? true : undefined}
        aria-describedby={describedBy || undefined}
        onClick={() => {
          if (!disabled) {
            setOpen(true);
          }
        }}
        className="w-fit rounded border border-slate-300 px-3 py-1 text-left text-slate-900"
      >
        {buttonLabel}
      </button>
      {hint && (
        <p id={hintId} className="text-sm text-slate-600">
          {hint}
        </p>
      )}
      {visibleNoticeMessage && (
        <p id={noticeId} role="alert" className="text-sm text-red-700">
          {visibleNoticeMessage}
        </p>
      )}
      {errorMessage && (
        <p id={errorId} role="alert" className="text-sm text-red-700">
          {errorMessage}
        </p>
      )}
      {open && (
        <CategoryDialogContent
          value={value}
          onChange={onChange}
          localOptionLabel={localOptionLabel}
          label={resolvedLabel}
          onClose={closeDialog}
          triggerRef={triggerRef}
        />
      )}
    </div>
  );
}
