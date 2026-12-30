import { describe, expect, it } from 'vitest';
import { ApiError, describeError } from './errors';

describe('describeError', () => {
  it('usa la clave de respaldo cuando el error no es ApiError', () => {
    expect(describeError(new Error('fallo inesperado'), 'filter.loadError')).toEqual({
      messageKey: 'filter.loadError',
      correlationId: null,
    });
    expect(describeError('error desconocido', 'filter.categoryError')).toEqual({
      messageKey: 'filter.categoryError',
      correlationId: null,
    });
  });

  it('elige el mensaje por código y solo muestra correlación en errores genéricos', () => {
    expect(
      describeError(
        new ApiError({ status: 429, code: 'RATE_LIMIT_EXCEEDED', correlationId: 'corr-1' }),
        'filter.loadError',
      ),
    ).toEqual({ messageKey: 'error.rateLimit', correlationId: null });
    expect(
      describeError(
        new ApiError({ status: 500, code: 'INTERNAL_ERROR', correlationId: 'corr-1' }),
        'filter.loadError',
      ),
    ).toEqual({ messageKey: 'error.generic', correlationId: 'corr-1' });
    expect(
      describeError(
        new ApiError({ status: 500, code: null, correlationId: 'corr-2' }),
        'filter.loadError',
      ),
    ).toEqual({ messageKey: 'error.generic', correlationId: 'corr-2' });
    expect(describeError(ApiError.network(), 'filter.categoryError')).toEqual({
      messageKey: 'error.network',
      correlationId: null,
    });
    expect(
      describeError(
        new ApiError({ status: 404, code: 'USER_PRODUCT_NOT_FOUND', correlationId: 'corr-404' }),
        'ownProducts.deleteError',
      ),
    ).toEqual({ messageKey: 'error.userProductNotFound', correlationId: null });
  });
});
