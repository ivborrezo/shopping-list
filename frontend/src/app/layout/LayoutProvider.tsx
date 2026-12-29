import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';
import { readStoredItem, writeStoredItem } from '../../storage';

export const LAYOUT_STORAGE_KEY = 'shoppinglist.layout';

export const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

export type Section = 'lists' | 'products';

type MenuState = 'collapsed' | 'expanded';

interface StoredLayout {
  menu: MenuState;
  panels: Section[];
}

interface LayoutState {
  isDesktop: boolean;
  desktopMenuCollapsed: boolean;
  mobileMenuOpen: boolean;
  listsPanelOpen: boolean;
  productsPanelOpen: boolean;
  focusedSection: Section | null;
}

type LayoutAction =
  | { type: 'setDesktop'; isDesktop: boolean }
  | { type: 'toggleDesktopMenu' }
  | { type: 'openMobileMenu' }
  | { type: 'closeMobileMenu' }
  | { type: 'openPanel'; section: Section }
  | { type: 'closePanel'; section: Section }
  | { type: 'setFocusedSection'; section: Section | null };

export interface LayoutContextValue extends LayoutState {
  toggleDesktopMenu: () => void;
  openMobileMenu: () => void;
  closeMobileMenu: () => void;
  openPanel: (section: Section) => void;
  closePanel: (section: Section) => void;
  setFocusedSection: (section: Section | null) => void;
}

function defaultStoredLayout(): StoredLayout {
  return { menu: 'expanded', panels: ['lists', 'products'] };
}

function readStoredLayout(): StoredLayout {
  const raw = readStoredItem('local', LAYOUT_STORAGE_KEY);
  if (raw === null) {
    return defaultStoredLayout();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return defaultStoredLayout();
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return defaultStoredLayout();
  }
  const record = parsed as Record<string, unknown>;
  const menu = record.menu;
  const panels = record.panels;
  if (menu !== 'collapsed' && menu !== 'expanded') {
    return defaultStoredLayout();
  }
  if (!Array.isArray(panels) || panels.length === 0) {
    return defaultStoredLayout();
  }
  const validPanels: Section[] = [];
  for (const panel of panels) {
    if (panel !== 'lists' && panel !== 'products') {
      return defaultStoredLayout();
    }
    if (validPanels.includes(panel)) {
      return defaultStoredLayout();
    }
    validPanels.push(panel);
  }
  return { menu, panels: validPanels };
}

function readIsDesktop(): boolean {
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  }
  return window.innerWidth >= 1024;
}

function initializeLayout(): LayoutState {
  const stored = readStoredLayout();
  return {
    isDesktop: readIsDesktop(),
    desktopMenuCollapsed: stored.menu === 'collapsed',
    mobileMenuOpen: false,
    listsPanelOpen: stored.panels.includes('lists'),
    productsPanelOpen: stored.panels.includes('products'),
    focusedSection: null,
  };
}

function layoutReducer(state: LayoutState, action: LayoutAction): LayoutState {
  switch (action.type) {
    case 'setDesktop':
      if (state.isDesktop === action.isDesktop) {
        return state;
      }
      return {
        ...state,
        isDesktop: action.isDesktop,
        mobileMenuOpen: false,
        focusedSection: null,
      };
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
    case 'openPanel': {
      if (!state.isDesktop) {
        return state;
      }
      if (action.section === 'lists') {
        if (state.listsPanelOpen && state.focusedSection === null) {
          return state;
        }
        return { ...state, listsPanelOpen: true, focusedSection: null };
      }
      if (state.productsPanelOpen && state.focusedSection === null) {
        return state;
      }
      return { ...state, productsPanelOpen: true, focusedSection: null };
    }
    case 'closePanel': {
      if (!state.isDesktop) {
        return state;
      }
      if (action.section === 'lists') {
        if (!state.listsPanelOpen) {
          return state;
        }
        if (state.productsPanelOpen) {
          return { ...state, listsPanelOpen: false, focusedSection: null };
        }
        return {
          ...state,
          listsPanelOpen: false,
          productsPanelOpen: true,
          focusedSection: null,
        };
      }
      if (!state.productsPanelOpen) {
        return state;
      }
      if (state.listsPanelOpen) {
        return { ...state, productsPanelOpen: false, focusedSection: null };
      }
      return {
        ...state,
        productsPanelOpen: false,
        listsPanelOpen: true,
        focusedSection: null,
      };
    }
    case 'setFocusedSection':
      if (!state.isDesktop || state.focusedSection === action.section) {
        return state;
      }
      return { ...state, focusedSection: action.section };
  }
}

export const LayoutContext = createContext<LayoutContextValue | null>(null);

export function LayoutProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(layoutReducer, null, initializeLayout);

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
    const panels: Section[] = [];
    if (state.listsPanelOpen) {
      panels.push('lists');
    }
    if (state.productsPanelOpen) {
      panels.push('products');
    }
    const stored: StoredLayout = {
      menu: state.desktopMenuCollapsed ? 'collapsed' : 'expanded',
      panels,
    };
    writeStoredItem('local', LAYOUT_STORAGE_KEY, JSON.stringify(stored));
  }, [state.isDesktop, state.desktopMenuCollapsed, state.listsPanelOpen, state.productsPanelOpen]);

  const toggleDesktopMenu = useCallback(() => dispatch({ type: 'toggleDesktopMenu' }), []);
  const openMobileMenu = useCallback(() => dispatch({ type: 'openMobileMenu' }), []);
  const closeMobileMenu = useCallback(() => dispatch({ type: 'closeMobileMenu' }), []);
  const openPanel = useCallback((section: Section) => dispatch({ type: 'openPanel', section }), []);
  const closePanel = useCallback(
    (section: Section) => dispatch({ type: 'closePanel', section }),
    [],
  );
  const setFocusedSection = useCallback(
    (section: Section | null) => dispatch({ type: 'setFocusedSection', section }),
    [],
  );

  const value = useMemo<LayoutContextValue>(
    () => ({
      ...state,
      toggleDesktopMenu,
      openMobileMenu,
      closeMobileMenu,
      openPanel,
      closePanel,
      setFocusedSection,
    }),
    [
      state,
      toggleDesktopMenu,
      openMobileMenu,
      closeMobileMenu,
      openPanel,
      closePanel,
      setFocusedSection,
    ],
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
