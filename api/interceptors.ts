import {
  AxiosHeaders,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';

import { clearAuthTokens, getAccessToken, getAuthInterceptorHandlers, getRefreshToken, setAuthTokens } from './auth-storage';
import { apiEnv } from './env';
import { ApiError } from './errors';
import { normalizeApiError } from './errors';
import type { AuthTokens } from './types';

type RetryableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

let refreshPromise: Promise<string | null> | null = null;
const API_SUCCESS_CODE = '10000';
const API_SUCCESS_CODE_NUMBER = 10000;
const API_AUTH_EXPIRED_CODE = '3005';

function isBusinessSuccess(code: unknown) {
  if (code === API_SUCCESS_CODE_NUMBER) {
    return true;
  }

  if (typeof code === 'string') {
    return code.trim() === API_SUCCESS_CODE;
  }

  return false;
}

function isAuthExpiredBusinessCode(code: unknown) {
  if (typeof code === 'number') {
    return String(code) === API_AUTH_EXPIRED_CODE;
  }

  if (typeof code === 'string') {
    return code.trim() === API_AUTH_EXPIRED_CODE;
  }

  return false;
}

async function handleAuthExpiredBusinessCode() {
  const handlers = getAuthInterceptorHandlers();

  await clearAuthTokens();
  await handlers.onAuthExpired?.();
}

function toBusinessError(response: AxiosResponse) {
  const payload = response.data as
    | {
        code?: unknown;
        msg?: unknown;
      }
    | undefined;

  const message =
    typeof payload?.msg === 'string' && payload.msg.trim()
      ? payload.msg.trim()
      : '请求失败，请稍后重试。';

  return new ApiError(message, {
    status: response.status,
    code: payload?.code ?? 'BUSINESS_ERROR',
    data: response.data,
    requestId: response.config.requestId,
    url: response.config.url,
    method: response.config.method?.toUpperCase(),
    isCanceled: false,
    isNetworkError: false,
    isTimeout: false,
  });
}

function maskSensitiveHeaders(headers: AxiosHeaders) {
  const plainHeaders = headers.toJSON();
  const authorization = plainHeaders.Authorization ?? plainHeaders.authorization;

  if (typeof authorization === 'string' && authorization.length > 0) {
    return {
      ...plainHeaders,
      Authorization: '***',
      authorization: '***',
    };
  }

  return plainHeaders;
}

function toPrettyJson(value: unknown) {
  try {
    return JSON.stringify(value ?? null, null, 2);
  } catch {
    return String(value);
  }
}

function logApiRequest(config: InternalAxiosRequestConfig) {
  const method = (config.method ?? 'GET').toUpperCase();
  const url = config.url ?? '';
  const headers = maskSensitiveHeaders(AxiosHeaders.from(config.headers));
  const query = config.params ?? null;
  const body = config.data ?? null;

  console.log(
    [
      `[API][REQ][${config.requestId ?? '-'}] ${method} ${url}`,
      `headers:\n${toPrettyJson(headers)}`,
      `query:\n${toPrettyJson(query)}`,
      `body:\n${toPrettyJson(body)}`,
    ].join('\n')
  );
}

function logApiResponse(response: AxiosResponse) {
  const requestId = response.config.requestId ?? '-';
  const method = (response.config.method ?? 'GET').toUpperCase();
  const url = response.config.url ?? '';
  const query = response.config.params ?? null;
  const requestBody = response.config.data ?? null;

  console.log(
    [
      `[API][RES][${requestId}] ${method} ${url} status=${response.status}`,
      `query:\n${toPrettyJson(query)}`,
      `requestBody:\n${toPrettyJson(requestBody)}`,
      `response:\n${toPrettyJson(response.data ?? null)}`,
    ].join('\n')
  );
}

function logApiError(error: any) {
  const requestId = error?.config?.requestId ?? '-';
  const method = (error?.config?.method ?? 'GET').toUpperCase();
  const url = error?.config?.url ?? '';
  const status = error?.response?.status ?? null;
  const query = error?.config?.params ?? null;
  const requestBody = error?.config?.data ?? null;
  const responseData = error?.response?.data ?? null;
  const message = error?.message ?? 'Unknown error';

  console.error(
    [
      `[API][ERR][${requestId}] ${method} ${url} status=${status ?? '-'} message=${message}`,
      `query:\n${toPrettyJson(query)}`,
      `requestBody:\n${toPrettyJson(requestBody)}`,
      `response:\n${toPrettyJson(responseData)}`,
    ].join('\n')
  );
}

function applyAuthorizationHeader(headers: AxiosHeaders, accessToken: string) {
  headers.set('Authorization', accessToken);
}

/**
 * 创建请求链路追踪用的 requestId。
 */
function createRequestId() {
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 从刷新 token 的返回结果中提取 accessToken。
 */
function resolveAccessToken(result: AuthTokens | string | null) {
  if (!result) {
    return null;
  }

  if (typeof result === 'string') {
    return result;
  }

  return result.accessToken ?? null;
}

/**
 * 刷新访问 token，并串行复用同一轮刷新请求。
 */
async function refreshAccessToken() {
  const handlers = getAuthInterceptorHandlers();
  const refreshToken = getRefreshToken();

  if (!handlers.refreshAccessToken) {
    return null;
  }

  if (!refreshPromise) {
    refreshPromise = Promise.resolve(handlers.refreshAccessToken(refreshToken))
      .then(async (result) => {
        if (!result) {
          return null;
        }

        const nextTokens =
          typeof result === 'string'
            ? {
                accessToken: result,
                refreshToken,
              }
            : {
                accessToken: result.accessToken ?? null,
                refreshToken: result.refreshToken ?? refreshToken,
              };

        await setAuthTokens(nextTokens);
        return resolveAccessToken(nextTokens);
      })
      .catch(async () => {
        await clearAuthTokens();
        throw new Error('REFRESH_ACCESS_TOKEN_FAILED');
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

/**
 * 为 axios 实例挂载统一的请求、响应拦截器。
 */
export function applyHttpInterceptors(instance: AxiosInstance) {
  instance.interceptors.request.use((config) => {
    const headers = AxiosHeaders.from(config.headers);
    const requestId = config.requestId ?? createRequestId();

    headers.set('Accept', 'application/json');
    headers.set('X-App-Env', apiEnv.appEnv);
    headers.set('X-Request-Id', requestId);

    if (config.data !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    if (!config.skipAuth) {
      const accessToken = getAccessToken();
      if (accessToken) {
        applyAuthorizationHeader(headers, accessToken);
      }
    }

    config.headers = headers;
    config.requestId = requestId;
    logApiRequest(config);

    return config;
  });

  instance.interceptors.response.use(
    async (response) => {
      logApiResponse(response);
      const payload = response.data as { code?: unknown } | null;
      if (payload && typeof payload === 'object' && 'code' in payload && !isBusinessSuccess(payload.code)) {
        if (isAuthExpiredBusinessCode(payload.code) && !response.config.skipAuthRefresh) {
          await handleAuthExpiredBusinessCode();
        }

        throw toBusinessError(response);
      }
      return response.data;
    },
    async (error) => {
      logApiError(error);
      const requestConfig = error.config as RetryableRequestConfig | undefined;
      const handlers = getAuthInterceptorHandlers();

      if (
        error.response?.status === 401 &&
        requestConfig &&
        !requestConfig.skipAuth &&
        !requestConfig.skipAuthRefresh &&
        !requestConfig._retry &&
        handlers.refreshAccessToken
      ) {
        requestConfig._retry = true;

        try {
          const nextAccessToken = await refreshAccessToken();

          if (nextAccessToken) {
            const headers = AxiosHeaders.from(
              requestConfig.headers as ConstructorParameters<typeof AxiosHeaders>[0]
            );
            applyAuthorizationHeader(headers, nextAccessToken);
            requestConfig.headers = headers;

            return instance.request(requestConfig);
          }
        } catch {
          await handlers.onAuthExpired?.();
          return Promise.reject(normalizeApiError(error));
        }
      }

      return Promise.reject(normalizeApiError(error));
    }
  );
}
