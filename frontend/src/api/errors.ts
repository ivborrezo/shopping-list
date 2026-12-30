export interface FieldError {
  field: string;
  code: string;
  message: string;
}

export type ApiErrorKind = 'http' | 'network';

export interface ApiErrorInit {
  kind?: ApiErrorKind;
  status?: number | null;
  code?: string | null;
  fieldErrors?: readonly FieldError[];
  correlationId?: string | null;
}

export const ERROR_MESSAGE_KEYS = {
  UNAUTHENTICATED: 'shell.sessionExpired.title',
  OWNER_MISMATCH: 'error.forbidden',
  ACCESS_DENIED: 'error.forbidden',
  RATE_LIMIT_EXCEEDED: 'error.rateLimit',
  SERVICE_UNAVAILABLE: 'error.serviceUnavailable',
  VALIDATION_FAILED: 'error.validation',
  LIST_NOT_FOUND: 'error.listNotFound',
  USER_PRODUCT_NOT_FOUND: 'error.userProductNotFound',
  INTERNAL_ERROR: 'error.generic',
} as const;

export const GENERIC_ERROR_KEY = 'error.generic';

export const NETWORK_ERROR_KEY = 'error.network';

export const CORRELATION_ID_KEY = 'error.correlationId';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;

  readonly status: number | null;

  readonly code: string | null;

  readonly fieldErrors: readonly FieldError[];

  readonly correlationId: string | null;

  constructor(init: ApiErrorInit = {}) {
    const kind = init.kind ?? 'http';
    const status = init.status ?? null;
    const code = init.code ?? null;
    const message = kind === 'network' ? 'NETWORK_ERROR' : (code ?? `HTTP_${status ?? 'UNKNOWN'}`);
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.fieldErrors = init.fieldErrors ?? [];
    this.correlationId = init.correlationId ?? null;
  }

  static network(): ApiError {
    return new ApiError({ kind: 'network' });
  }
}

export function errorMessageKey(error: ApiError): string {
  if (error.kind === 'network') {
    return NETWORK_ERROR_KEY;
  }
  if (error.code !== null && Object.hasOwn(ERROR_MESSAGE_KEYS, error.code)) {
    return ERROR_MESSAGE_KEYS[error.code as keyof typeof ERROR_MESSAGE_KEYS];
  }
  return GENERIC_ERROR_KEY;
}

export function showsCorrelationId(error: ApiError): boolean {
  return (
    error.kind === 'http' &&
    error.correlationId !== null &&
    error.correlationId.trim() !== '' &&
    errorMessageKey(error) === GENERIC_ERROR_KEY
  );
}

export interface ErrorPresentation {
  messageKey: string;
  correlationId: string | null;
}

export function describeError(error: unknown, fallbackKey: string): ErrorPresentation {
  if (!(error instanceof ApiError)) {
    return { messageKey: fallbackKey, correlationId: null };
  }
  return {
    messageKey: errorMessageKey(error),
    correlationId: showsCorrelationId(error) ? error.correlationId : null,
  };
}
