import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, RefObject } from 'react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  pending?: boolean;
  errorMessage?: string | null;
  errorDetail?: string | null;
  fallbackFocusRef?: RefObject<HTMLElement | null>;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  );
}

function ConfirmDialogContent({
  title,
  body,
  confirmLabel,
  cancelLabel,
  pending = false,
  errorMessage,
  errorDetail,
  fallbackFocusRef,
  onConfirm,
  onCancel,
}: Omit<ConfirmDialogProps, 'open'>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const bodyId = useId();
  const errorId = useId();

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const fallbackFocus = fallbackFocusRef?.current ?? null;
    const dialog = dialogRef.current;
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
    cancelButtonRef.current?.focus();
    return () => {
      const previous = previousFocusRef.current;
      if (previous?.isConnected) {
        previous.focus();
        return;
      }
      fallbackFocus?.focus();
    };
  }, [fallbackFocusRef]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!pending) {
        onCancel();
      }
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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={errorMessage ? `${bodyId} ${errorId}` : bodyId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) {
          onCancel();
        }
      }}
      onKeyDown={handleKeyDown}
      className="max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
    >
      <h2 id={titleId} className="text-lg font-semibold text-slate-900">
        {title}
      </h2>
      <p id={bodyId} className="mt-2 text-sm text-slate-700">
        {body}
      </p>
      {errorMessage && (
        <div id={errorId} role="alert" className="mt-3 text-sm text-red-700">
          <p>{errorMessage}</p>
          {errorDetail && <p className="mt-1">{errorDetail}</p>}
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button
          ref={cancelButtonRef}
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          aria-busy={pending || undefined}
          onClick={() => void onConfirm()}
          disabled={pending}
          className="rounded bg-red-700 px-3 py-1 text-sm font-medium text-white"
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

export function ConfirmDialog({ open, ...props }: ConfirmDialogProps) {
  if (!open) {
    return null;
  }
  return <ConfirmDialogContent {...props} />;
}
