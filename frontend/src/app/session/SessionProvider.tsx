import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import { getSession, isUnauthenticated, logout, resolveGatewayUrl } from '../../api/session';
import type { SessionUser } from '../../api/types';
import {
  clearReturnTo,
  currentLocationPath,
  rememberReturnTo,
} from '../../features/session/returnTo';

export type SessionStatus = 'loading' | 'unchecked' | 'guest' | 'authenticated' | 'expired';

export interface SessionContextValue {
  status: SessionStatus;
  user: SessionUser | null;
  logoutError: boolean;
  logoutPending: boolean;
  allowReturnTo: boolean;
  retrySessionCheck: () => void;
  logout: () => Promise<void>;
  expireSession: () => void;
}

interface SessionState {
  status: SessionStatus;
  user: SessionUser | null;
  logoutError: boolean;
  logoutPending: boolean;
  allowReturnTo: boolean;
}

type SessionAction =
  | { type: 'checkStarted' }
  | { type: 'authenticated'; user: SessionUser }
  | { type: 'guest' }
  | { type: 'checkFailed' }
  | { type: 'logoutStarted' }
  | { type: 'logoutFailed' }
  | { type: 'loggedOut' }
  | { type: 'expired' };

const INITIAL_STATE: SessionState = {
  status: 'loading',
  user: null,
  logoutError: false,
  logoutPending: false,
  allowReturnTo: true,
};

function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'checkStarted':
      return {
        status: 'loading',
        user: null,
        logoutError: false,
        logoutPending: false,
        allowReturnTo: true,
      };
    case 'authenticated':
      return {
        status: 'authenticated',
        user: action.user,
        logoutError: false,
        logoutPending: false,
        allowReturnTo: true,
      };
    case 'guest':
      return {
        status: 'guest',
        user: null,
        logoutError: false,
        logoutPending: false,
        allowReturnTo: true,
      };
    case 'checkFailed':
      return {
        status: 'unchecked',
        user: null,
        logoutError: false,
        logoutPending: false,
        allowReturnTo: true,
      };
    case 'logoutStarted':
      return { ...state, logoutError: false, logoutPending: true };
    case 'logoutFailed':
      return { ...state, logoutError: true, logoutPending: false };
    case 'loggedOut':
      return {
        status: 'guest',
        user: null,
        logoutError: false,
        logoutPending: false,
        allowReturnTo: false,
      };
    case 'expired':
      return {
        status: 'expired',
        user: null,
        logoutError: false,
        logoutPending: false,
        allowReturnTo: false,
      };
  }
}

export const SessionContext = createContext<SessionContextValue | null>(null);

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function rememberCurrentLocation(): void {
  const path = currentLocationPath();
  if (path !== '/') {
    rememberReturnTo(path);
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(sessionReducer, INITIAL_STATE);
  const [checkAttempt, dispatchCheckAttempt] = useReducer((attempt: number) => attempt + 1, 0);
  const logoutInFlightRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    dispatch({ type: 'checkStarted' });
    getSession(controller.signal)
      .then((user) => {
        if (active) {
          dispatch({ type: 'authenticated', user });
        }
      })
      .catch((error: unknown) => {
        if (!active || isAbortError(error)) {
          return;
        }
        if (isUnauthenticated(error)) {
          dispatch({ type: 'guest' });
        } else {
          dispatch({ type: 'checkFailed' });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [checkAttempt]);

  const retrySessionCheck = useCallback(() => {
    dispatchCheckAttempt();
  }, []);

  const expireSession = useCallback(() => {
    rememberCurrentLocation();
    dispatch({ type: 'expired' });
  }, []);

  const logoutSession = useCallback(async () => {
    if (logoutInFlightRef.current) {
      return;
    }
    logoutInFlightRef.current = true;
    dispatch({ type: 'logoutStarted' });
    try {
      const response = await logout();
      clearReturnTo();
      dispatch({ type: 'loggedOut' });
      window.location.assign(resolveGatewayUrl(response.continueUrl));
    } catch (error) {
      if (isUnauthenticated(error)) {
        rememberCurrentLocation();
        dispatch({ type: 'expired' });
      } else {
        dispatch({ type: 'logoutFailed' });
      }
    } finally {
      logoutInFlightRef.current = false;
    }
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      status: state.status,
      user: state.user,
      logoutError: state.logoutError,
      logoutPending: state.logoutPending,
      allowReturnTo: state.allowReturnTo,
      retrySessionCheck,
      logout: logoutSession,
      expireSession,
    }),
    [state, retrySessionCheck, logoutSession, expireSession],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
