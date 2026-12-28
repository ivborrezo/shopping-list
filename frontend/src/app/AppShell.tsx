import { useCallback, useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';
import { LanguageSelector } from '../components/LanguageSelector';
import { registrationUrl, recoveryUrl } from '../api/session';
import { useSession } from './session/useSession';
import { useLayout } from './layout/LayoutProvider';
import { useSwipeGesture } from './layout/useSwipeGesture';

function SidebarContent() {
  const { t } = useTranslation();
  const { status, user, logoutError, logout, retrySessionCheck } = useSession();
  const identity = user?.name?.trim() || user?.email?.trim() || t('shell.identity.fallback');

  return (
    <div className="flex flex-col gap-4">
      <LanguageSelector />
      {status === 'authenticated' && (
        <div className="flex flex-col gap-2">
          <p className="font-medium text-slate-900">{identity}</p>
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded border border-slate-300 px-3 py-1 text-left text-sm text-slate-900"
          >
            {t('shell.identity.logout')}
          </button>
          {logoutError && (
            <p role="alert" className="text-sm text-red-700">
              {t('shell.logout.error')}
            </p>
          )}
        </div>
      )}
      {status === 'guest' && (
        <div className="flex flex-col gap-2 text-sm">
          <a href={registrationUrl()} className="text-slate-900 underline">
            {t('shell.auth.register')}
          </a>
          <a href={recoveryUrl()} className="text-slate-900 underline">
            {t('shell.auth.recover')}
          </a>
        </div>
      )}
      {status === 'unchecked' && (
        <div role="alert" className="flex flex-col gap-2">
          <p className="text-sm text-slate-700">{t('shell.sessionCheck.error')}</p>
          <button
            type="button"
            onClick={retrySessionCheck}
            className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-900"
          >
            {t('shell.sessionCheck.retry')}
          </button>
        </div>
      )}
    </div>
  );
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  );
}

function MobileMenuDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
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
    closeButtonRef.current?.focus();
  }, []);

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

  return (
    <dialog
      ref={dialogRef}
      id="mobile-menu"
      aria-label={t('shell.menu.label')}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={handleKeyDown}
      className="m-0 h-full max-h-none w-72 max-w-[85vw] bg-white p-4 shadow-xl"
    >
      <div className="mb-4 flex justify-end">
        <button
          ref={closeButtonRef}
          type="button"
          aria-label={t('shell.menu.close')}
          onClick={onClose}
          className="rounded border border-slate-300 px-2 py-1 text-slate-900"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <SidebarContent />
    </dialog>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const {
    isDesktop,
    desktopMenuCollapsed,
    mobileMenuOpen,
    toggleDesktopMenu,
    openMobileMenu,
    closeMobileMenu,
  } = useLayout();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const previousLocationKey = useRef(location.key);

  useEffect(() => {
    if (previousLocationKey.current !== location.key) {
      previousLocationKey.current = location.key;
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [location.key]);

  const handleCloseMobileMenu = useCallback(() => {
    closeMobileMenu();
    menuButtonRef.current?.focus();
  }, [closeMobileMenu]);

  const swipeHandlers = useSwipeGesture({
    enabled: !isDesktop,
    onSwipeRight: openMobileMenu,
  });

  const menuButtonLabel = isDesktop
    ? desktopMenuCollapsed
      ? t('shell.menu.open')
      : t('shell.menu.close')
    : t('shell.menu.open');

  const handleMenuButton = () => {
    if (isDesktop) {
      toggleDesktopMenu();
    } else if (mobileMenuOpen) {
      handleCloseMobileMenu();
    } else {
      openMobileMenu();
    }
  };

  const showDesktopSidebar = isDesktop && !desktopMenuCollapsed;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {showDesktopSidebar && (
        <aside
          id="app-sidebar"
          aria-label={t('shell.menu.label')}
          className="w-64 border-r border-slate-200 bg-white p-4"
        >
          <SidebarContent />
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <button
            ref={menuButtonRef}
            type="button"
            aria-label={menuButtonLabel}
            aria-expanded={isDesktop ? showDesktopSidebar : mobileMenuOpen}
            aria-controls={
              isDesktop
                ? showDesktopSidebar
                  ? 'app-sidebar'
                  : undefined
                : mobileMenuOpen
                  ? 'mobile-menu'
                  : undefined
            }
            onClick={handleMenuButton}
            className="rounded border border-slate-300 px-2 py-1 text-slate-900"
          >
            <span aria-hidden="true">☰</span>
          </button>
          <span className="font-medium text-slate-700">{t('shell.section.lists')}</span>
        </header>
        <main
          ref={mainRef}
          tabIndex={-1}
          style={{ touchAction: 'pan-y' }}
          className="flex-1 p-4 outline-none"
          {...swipeHandlers}
        >
          <Outlet />
        </main>
      </div>
      {!isDesktop && mobileMenuOpen && <MobileMenuDialog onClose={handleCloseMobileMenu} />}
    </div>
  );
}
