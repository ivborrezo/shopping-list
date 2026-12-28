import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';

export const LAYOUT_STORAGE_KEY = 'shoppinglist.layout';

export const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

interface LayoutState {
  isDesktop: boolean;
  desktopMenuCollapsed: boolean;
  mobileMenuOpen: boolean;
}

type LayoutAction =
  | { type: 'setDesktop'; isDesktop: boolean }
  | { type: 'toggleDesktopMenu' }
  | { type: 'openMobileMenu' }
  | { type: 'closeMobileMenu' };

export interface LayoutContextValue extends LayoutState {
  toggleDesktopMenu: () => void;
  openMobileMenu: () => void;
  closeMobileMenu: () => void;
}

function readDesktopMenuCollapsed(): boolean {
  try {
    return localStorage.getItem(LAYOUT_STORAGE_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

function readIsDesktop(): boolean {
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  }
  return window.innerWidth >= 1024;
}

function layoutReducer(state: LayoutState, action: LayoutAction): LayoutState {
  switch (action.type) {
    case 'setDesktop':
      if (state.isDesktop === action.isDesktop) {
        return state;
      }
      return { ...state, isDesktop: action.isDesktop, mobileMenuOpen: false };
    case 'toggleDesktopMenu':
      if (!state.isDesktop) {
        return state;
      }
      return { ...state, desktopMenuCollapsed: !state.desktopMenuCollapsed };
    case 'openMobileMenu':
      if (state.isDesktop) {
        return state;
      }
      return { ...state, mobileMenuOpen: true };
    case 'closeMobileMenu':
      return { ...state, mobileMenuOpen: false };
  }
}

export const LayoutContext = createContext<LayoutContextValue | null>(null);

export function LayoutProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(
    (current: LayoutState, action: LayoutAction) => layoutReducer(current, action),
    {
      isDesktop: readIsDesktop(),
      desktopMenuCollapsed: readDesktopMenuCollapsed(),
      mobileMenuOpen: false,
    },
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const update = () => dispatch({ type: 'setDesktop', isDesktop: mediaQuery.matches });
    mediaQuery.addEventListener('change', update);
    return () => mediaQuery.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!state.isDesktop) {
      return;
    }
    try {
      localStorage.setItem(
        LAYOUT_STORAGE_KEY,
        state.desktopMenuCollapsed ? 'collapsed' : 'expanded',
      );
    } catch {
      // Sin almacenamiento disponible se mantiene la disposición en memoria.
    }
  }, [state.isDesktop, state.desktopMenuCollapsed]);

  const value = useMemo<LayoutContextValue>(
    () => ({
      ...state,
      toggleDesktopMenu: () => dispatch({ type: 'toggleDesktopMenu' }),
      openMobileMenu: () => dispatch({ type: 'openMobileMenu' }),
      closeMobileMenu: () => dispatch({ type: 'closeMobileMenu' }),
    }),
    [state],
  );

  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}

export function useLayout(): LayoutContextValue {
  const context = useContext(LayoutContext);
  if (context === null) {
    throw new Error('useLayout debe usarse dentro de LayoutProvider');
  }
  return context;
}
