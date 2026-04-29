import { ApiError } from './errors';
import type { ApiResult } from './modules/openapi-types';

const API_SUCCESS_CODE = '10000';
const API_SUCCESS_CODE_NUMBER = 10000;

function isSuccessfulApiCode(code: ApiResult['code']) {
  if (code === API_SUCCESS_CODE_NUMBER) {
    return true;
  }

  if (typeof code === 'string') {
    return code.trim() === API_SUCCESS_CODE;
  }

  return false;
}

/**
 * 断言业务响应成功，否则抛出统一错误。
 */
export function assertApiResult<T>(result: ApiResult<T>, fallbackMessage = 'Request failed.') {
  if (!isSuccessfulApiCode(result?.code)) {
    throw new ApiError(result.msg?.trim() || fallbackMessage, {
      code: result?.code ?? 'BUSINESS_ERROR',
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
