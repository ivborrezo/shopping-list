import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { readOwnProductsRouteState, useOwnProducts } from './useOwnProducts';

type OwnProductsContextValue = ReturnType<typeof useOwnProducts>;

const OwnProductsContext = createContext<OwnProductsContextValue | null>(null);

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

function readOwnListVisited(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'ownListVisited' in state &&
    (state as { ownListVisited?: unknown }).ownListVisited === true
  );
}

export function OwnProductsLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const isIndex = normalizePath(location.pathname) === '/productos/mis-productos';
  const enabled = isIndex || readOwnListVisited(location.state);
  const previousPathRef = useRef(location.pathname);
  const loadedRef = useRef(false);

  const ownProducts = useOwnProducts({ enabled });
  const { updateProductInList, removeProductFromList, reload } = ownProducts;

  useEffect(() => {
    const previousPath = previousPathRef.current;
    previousPathRef.current = location.pathname;
    if (!isIndex) {
      return;
    }
    const state = readOwnProductsRouteState(location.state);
    if (state.updatedProduct) {
      updateProductInList(state.updatedProduct);
    }
    if (state.removedProductId) {
      removeProductFromList(state.removedProductId);
    }
    const wasLoaded = loadedRef.current;
    if (
      state.createdProduct &&
      previousPath !== location.pathname &&
      previousPath.startsWith('/productos/mis-productos/') &&
      wasLoaded
    ) {
      reload();
    }
    loadedRef.current = true;
  }, [
    isIndex,
    location.key,
    location.pathname,
    location.state,
    removeProductFromList,
    reload,
    updateProductInList,
  ]);

  return <OwnProductsContext.Provider value={ownProducts}>{children}</OwnProductsContext.Provider>;
}

export function useOwnProductsContext(): OwnProductsContextValue {
  const context = useContext(OwnProductsContext);
  if (context === null) {
    throw new Error('useOwnProductsContext debe usarse dentro de OwnProductsLayout');
  }
  return context;
}
