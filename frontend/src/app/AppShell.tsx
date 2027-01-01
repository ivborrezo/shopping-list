import { useCallback, useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { LanguageSelector } from '../components/LanguageSelector';
import { registrationUrl, recoveryUrl } from '../api/session';
import { ListsPage } from '../features/lists/ListsPage';
import { ListDetailPage } from '../features/lists/ListDetailPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { OwnProductForm } from '../features/own-products/OwnProductForm';
import { OwnProductsLayout } from '../features/own-products/OwnProductsLayout';
import { OwnProductsPage } from '../features/own-products/OwnProductsPage';
import { SessionGuard } from '../features/session/SessionGuard';
import { useSession } from './session/useSession';
import { useLayout, type Section } from './layout/LayoutProvider';
import { useSwipeGesture } from './layout/useSwipeGesture';

type ProductsView = 'catalog' | 'own';

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

type ProductFormRoute = { kind: 'new' } | { kind: 'edit'; id: string };

function productFormFromPath(pathname: string): ProductFormRoute | null {
  const normalized = normalizePath(pathname);
  if (normalized === '/productos/mis-productos/nuevo') {
    return { kind: 'new' };
  }
  const match = /^\/productos\/mis-productos\/([^/]+)$/.exec(normalized);
  if (match?.[1]) {
    let id = match[1];
    try {
      id = decodeURIComponent(match[1]);
    } catch {
      return null;
    }
    return { kind: 'edit', id };
  }
  return null;
}

function listDetailFromPath(pathname: string): { id: string } | null {
  const normalized = normalizePath(pathname);
  const match = /^\/listas\/([^/]+)$/.exec(normalized);
  if (!match?.[1]) {
    return null;
  }
  let id = match[1];
  try {
    id = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return { id };
}

function isListDetailPath(pathname: string): boolean {
  return listDetailFromPath(pathname) !== null;
}

function isOwnProductsPath(pathname: string): boolean {
  const normalized = normalizePath(pathname);
  return normalized === '/productos/mis-productos' || productFormFromPath(normalized) !== null;
}

function sectionFromPath(pathname: string): Section | null {
  const normalized = normalizePath(pathname);
  if (normalized === '/listas' || isListDetailPath(normalized)) {
    return 'lists';
  }
  if (normalized === '/productos/catalogo' || isOwnProductsPath(normalized)) {
    return 'products';
  }
  return null;
}

function productsViewFromPath(pathname: string): ProductsView {
  return isOwnProductsPath(pathname) ? 'own' : 'catalog';
}

function sectionPath(section: Section): string {
  return section === 'lists' ? '/listas' : '/productos/catalogo';
}

export function ProductsViewSwitch() {
  const { t } = useTranslation();
  const location = useLocation();
  const activeView = productsViewFromPath(location.pathname);
  const views: Array<{ view: ProductsView; path: string; label: string }> = [
    { view: 'catalog', path: '/productos/catalogo', label: t('shell.products.catalog') },
    { view: 'own', path: '/productos/mis-productos', label: t('shell.products.own') },
  ];

  return (
    <nav
      aria-label={t('shell.section.products')}
      className="mb-4 flex gap-4 border-b border-slate-200 pb-2"
    >
      {views.map(({ view, path, label }) => {
        const active = view === activeView;
        return (
          <Link
            key={view}
            to={path}
            aria-current={active ? 'page' : undefined}
            className={
              active ? 'font-medium text-slate-900 underline underline-offset-4' : 'text-slate-700'
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function SidebarContent() {
  const { t } = useTranslation();
  const { status, user, logoutError, logoutPending, logout } = useSession();
  const identity = user?.name?.trim() || user?.email?.trim() || t('shell.identity.fallback');

  return (
    <div className="flex flex-col gap-4">
      {status === 'authenticated' && (
        <div className="flex flex-col gap-2">
          <p className="font-medium text-slate-900">{identity}</p>
          <button
            type="button"
            aria-disabled={logoutPending || undefined}
            onClick={() => {
              if (!logoutPending) {
                void logout();
              }
            }}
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
      <LanguageSelector />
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

function SectionPanel({
  section,
  label,
  onClose,
  children,
}: {
  section: Section;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section
      id={`${section}-panel`}
      aria-label={label}
      className="flex min-w-0 flex-1 flex-col border-slate-200 p-4 [&:not(:last-child)]:border-r"
    >
      <div className="mb-2 flex justify-end">
        <button
          type="button"
          aria-label={t('shell.panel.close', { sección: label })}
          onClick={onClose}
          className="rounded border border-slate-300 px-2 py-1 text-slate-900"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    isDesktop,
    desktopMenuCollapsed,
    mobileMenuOpen,
    listsPanelOpen,
    productsPanelOpen,
    focusedSection,
    toggleDesktopMenu,
    openMobileMenu,
    closeMobileMenu,
    openPanel,
    closePanel,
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

  const currentSection = sectionFromPath(location.pathname);
  const ownProductsPath = isOwnProductsPath(location.pathname);
  const productFormRoute = productFormFromPath(location.pathname);
  const listDetailRoute = listDetailFromPath(location.pathname);

  const swipeHandlers = useSwipeGesture({
    enabled: !isDesktop,
    onSwipeRight: () => {
      if (currentSection === 'products') {
        navigate(sectionPath('lists'));
        return;
      }
      openMobileMenu();
    },
    onSwipeLeft: () => {
      if (currentSection === 'lists') {
        navigate(sectionPath('products'));
      }
    },
  });

  const menuButtonLabel = isDesktop
    ? desktopMenuCollapsed
      ? t('shell.menu.open')
      : t('shell.menu.close')
    : mobileMenuOpen
      ? t('shell.menu.close')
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
  const showDesktopPanels = isDesktop && currentSection !== null;
  const effectiveFocusedSection =
    focusedSection !== null
      ? focusedSection
      : listDetailRoute !== null
        ? 'lists'
        : productFormRoute !== null
          ? 'products'
          : null;
  const listsVisible =
    effectiveFocusedSection !== null ? effectiveFocusedSection === 'lists' : listsPanelOpen;
  const productsVisible =
    effectiveFocusedSection !== null ? effectiveFocusedSection === 'products' : productsPanelOpen;

  const handleSectionClick = (section: Section) => {
    if (!isDesktop) {
      if (currentSection !== section) {
        navigate(sectionPath(section));
      }
      return;
    }
    const visible = section === 'lists' ? listsVisible : productsVisible;
    if (!visible) {
      openPanel(section);
    }
    if (currentSection !== section) {
      navigate(sectionPath(section));
    }
  };

  const sections: Array<{ section: Section; label: string; active: boolean }> = [
    {
      section: 'lists',
      label: t('shell.section.lists'),
      active:
        currentSection !== null &&
        (isDesktop ? showDesktopPanels && listsVisible : currentSection === 'lists'),
    },
    {
      section: 'products',
      label: t('shell.section.products'),
      active:
        currentSection !== null &&
        (isDesktop ? showDesktopPanels && productsVisible : currentSection === 'products'),
    },
  ];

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
          <div className="flex items-center gap-4">
            {sections.map(({ section, label, active }) => (
              <button
                key={section}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSectionClick(section)}
                className={
                  active
                    ? 'font-medium text-slate-900 underline underline-offset-4'
                    : 'text-slate-700'
                }
              >
                {label}
              </button>
            ))}
          </div>
        </header>
        <main
          ref={mainRef}
          tabIndex={-1}
          style={{ touchAction: 'pan-y' }}
          className="app-shell-main flex-1"
          {...swipeHandlers}
        >
          {showDesktopPanels ? (
            <SessionGuard>
              <div className="flex min-h-full">
                {listsVisible && (
                  <SectionPanel
                    section="lists"
                    label={t('shell.section.lists')}
                    onClose={() => closePanel('lists')}
                  >
                    {listDetailRoute !== null ? (
                      <ListDetailPage listId={listDetailRoute.id} />
                    ) : (
                      <ListsPage />
                    )}
                  </SectionPanel>
                )}
                {productsVisible && (
                  <SectionPanel
                    section="products"
                    label={t('shell.section.products')}
                    onClose={() => closePanel('products')}
                  >
                    <ProductsViewSwitch />
                    {ownProductsPath ? (
                      <OwnProductsLayout>
                        {productFormRoute !== null ? (
                          <OwnProductForm
                            productId={
                              productFormRoute.kind === 'edit' ? productFormRoute.id : undefined
                            }
                          />
                        ) : (
                          <OwnProductsPage />
                        )}
                      </OwnProductsLayout>
                    ) : (
                      <CatalogPage />
                    )}
                  </SectionPanel>
                )}
              </div>
            </SessionGuard>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
      {!isDesktop && mobileMenuOpen && <MobileMenuDialog onClose={handleCloseMobileMenu} />}
    </div>
  );
}
