import { ApiError } from './errors';
import type { ApiResult } from './modules/openapi-types';

/**
 * 断言业务响应成功，否则抛出统一错误。
 */
export function assertApiResult<T>(result: ApiResult<T>, fallbackMessage = 'Request failed.') {
  if (result?.status === false) {
    throw new ApiError(result.msg?.trim() || fallbackMessage, {
      code: result.code ?? 'BUSINESS_ERROR',
      data: result,
    });
  }

  return result;
}

/**
 * 从业务响应中解包 data。
 */
export function unwrapApiResult<T>(
  result: ApiResult<T>,
  options?: {
    allowEmpty?: boolean;
    fallbackMessage?: string;
  }
) {
  const safeResult = assertApiResult(result, options?.fallbackMessage);

  if (safeResult.data === undefined && !options?.allowEmpty) {
    throw new ApiError(safeResult.msg?.trim() || 'Missing response data.', {
      code: safeResult.code ?? 'EMPTY_DATA',
      data: safeResult,
    });
  }

  return safeResult.data;
}
