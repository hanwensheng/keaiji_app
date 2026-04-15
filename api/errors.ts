import axios from 'axios';

/**
 * 统一的接口错误类型。
 */
export class ApiError extends Error {
  status?: number;
  code?: string | number;
  data?: any;
  requestId?: string;
  url?: string;
  method?: string;
  isNetworkError: boolean;
  isTimeout: boolean;
  isCanceled: boolean;

  constructor(message: string, details: any = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = details.status;
    this.code = details.code;
    this.data = details.data;
    this.requestId = details.requestId;
    this.url = details.url;
    this.method = details.method;
    this.isNetworkError = details.isNetworkError;
    this.isTimeout = details.isTimeout;
    this.isCanceled = details.isCanceled;
  }
}

/**
 * 从响应头对象中按 key 安全读取字符串值。
 */
function getHeader(headers: unknown, key: string) {
  if (!headers || typeof headers !== 'object') {
    return undefined;
  }

  const normalizedKey = key.toLowerCase();
  const entries = Object.entries(headers as Record<string, unknown>);
  const matched = entries.find(([entryKey]) => entryKey.toLowerCase() === normalizedKey);

  return typeof matched?.[1] === 'string' ? matched[1] : undefined;
}

/**
 * 从后端响应体中提取可读错误信息。
 */
function getMessageFromData(data: unknown) {
  if (!data || typeof data !== 'object') {
    return undefined;
  }

  const source = data as Record<string, unknown>;
  const message = source.message ?? source.msg ?? source.error;
  return typeof message === 'string' && message.trim().length > 0 ? message : undefined;
}

/**
 * 从后端响应体中提取业务错误码。
 */
function getCodeFromData(data: unknown) {
  if (!data || typeof data !== 'object') {
    return undefined;
  }

  const source = data as Record<string, unknown>;
  const code = source.code ?? source.errorCode ?? source.statusCode;

  if (typeof code === 'string' || typeof code === 'number') {
    return code;
  }

  return undefined;
}

/**
 * 根据 HTTP 状态码生成兜底错误码。
 */
function fallbackCode(status?: number) {
  if (status === 401) {
    return 'UNAUTHORIZED';
  }

  if (status === 403) {
    return 'FORBIDDEN';
  }

  if (status === 404) {
    return 'NOT_FOUND';
  }

  if (typeof status === 'number' && status >= 500) {
    return 'SERVER_ERROR';
  }

  return 'UNKNOWN_ERROR';
}

/**
 * 根据 HTTP 状态码生成兜底错误文案。
 */
function fallbackMessage(status?: number) {
  if (status === 401) {
    return 'Login has expired. Please sign in again.';
  }

  if (status === 403) {
    return 'You do not have permission to perform this action.';
  }

  if (status === 404) {
    return 'The requested resource could not be found.';
  }

  if (typeof status === 'number' && status >= 500) {
    return 'The server is temporarily unavailable.';
  }

  return 'Request failed.';
}

/**
 * 将任意请求异常标准化为统一的 ApiError。
 */
export function normalizeApiError(error: unknown) {
  if (!axios.isAxiosError(error)) {
    return new ApiError(error instanceof Error ? error.message : 'Unknown request error.', {
      code: 'UNKNOWN_ERROR',
      isCanceled: false,
      isNetworkError: false,
      isTimeout: false,
    });
  }

  const status = error.response?.status;
  const data = error.response?.data;
  const isTimeout = error.code === 'ECONNABORTED';
  const isCanceled = error.code === 'ERR_CANCELED';
  const isNetworkError = !error.response && !isTimeout && !isCanceled;
  const code =
    isTimeout
      ? 'TIMEOUT_ERROR'
      : isCanceled
        ? 'CANCELED_ERROR'
        : isNetworkError
          ? 'NETWORK_ERROR'
          : getCodeFromData(data) ?? fallbackCode(status);

  const message =
    isTimeout
      ? 'The request timed out.'
      : isCanceled
        ? 'The request was canceled.'
        : isNetworkError
          ? 'Unable to reach the server.'
          : getMessageFromData(data) ?? error.message ?? fallbackMessage(status);

  return new ApiError(message, {
    status,
    code,
    data,
    requestId: getHeader(error.response?.headers, 'x-request-id') ?? error.config?.requestId,
    url: error.config?.url,
    method: error.config?.method?.toUpperCase(),
    isCanceled,
    isNetworkError,
    isTimeout,
  });
}
