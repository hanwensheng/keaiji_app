import {
  AxiosHeaders,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';

import { showGlobalToast } from '@/components/ui/toast-service';
import { clearAuthTokens, getAccessToken, getAuthInterceptorHandlers, getRefreshToken, setAuthTokens } from './auth-storage';
import { isDebugLogEnabled, redactSensitiveData, toDebugJson } from './debug-log';
import { apiEnv } from './env';
import { ApiError, normalizeApiError } from './errors';
import type { AuthTokens } from './types';

type RetryableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

let refreshPromise: Promise<string | null> | null = null;
let authExpiredTask: Promise<void> | null = null;
const API_SUCCESS_CODE = '10000';
const API_SUCCESS_CODE_NUMBER = 10000;
const AUTH_EXPIRED_BUSINESS_CODES = new Set(['3003', '3004', '3005']);
const BUSINESS_ERROR_TOAST_DEDUPE_MS = 1200;
const AUTH_EXPIRED_TOAST_MESSAGE = '请先登录后再继续';
const AUTH_EXPIRED_TOAST_DEDUPE_MS = 1200;

let lastBusinessErrorToast:
  | {
      message: string;
      shownAt: number;
    }
  | undefined;

function isBusinessSuccess(code: unknown) {
  if (code === API_SUCCESS_CODE_NUMBER) {
    return true;
  }

  if (typeof code === 'string') {
    return code.trim() === API_SUCCESS_CODE;
  }

  return false;
}

function normalizeBusinessCode(code: unknown) {
  return String(code ?? '').trim();
}

function isAuthExpiredBusinessCode(code: unknown) {
  return AUTH_EXPIRED_BUSINESS_CODES.has(normalizeBusinessCode(code));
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

async function handleAuthExpired(requestToken?: unknown) {
  // Several in-flight requests can fail together. They must result in one logout
  // and one route replacement instead of repeatedly replacing the login screen.
  if (!requestToken || requestToken !== getAccessToken()) {
    return;
  }

  if (!authExpiredTask) {
    authExpiredTask = (async () => {
      const handlers = getAuthInterceptorHandlers();

      showGlobalToast(AUTH_EXPIRED_TOAST_MESSAGE, { dedupeMs: AUTH_EXPIRED_TOAST_DEDUPE_MS });
      await clearAuthTokens();
      await handlers.onAuthExpired?.();
    })().finally(() => {
      authExpiredTask = null;
    });
  }

  await authExpiredTask;
}

function showBusinessErrorToast(message: string) {
  const now = Date.now();

  if (
    lastBusinessErrorToast?.message === message &&
    now - lastBusinessErrorToast.shownAt < BUSINESS_ERROR_TOAST_DEDUPE_MS
  ) {
    return;
  }

  lastBusinessErrorToast = {
    message,
    shownAt: now,
  };

  showGlobalToast(message, { dedupeMs: BUSINESS_ERROR_TOAST_DEDUPE_MS });
}

function maskSensitiveHeaders(headers: AxiosHeaders) {
  return redactSensitiveData(headers.toJSON());
}

function logApiRequest(config: InternalAxiosRequestConfig) {
  if (!isDebugLogEnabled()) {
    return;
  }

  const method = (config.method ?? 'GET').toUpperCase();
  const url = config.url ?? '';
  const headers = maskSensitiveHeaders(AxiosHeaders.from(config.headers));
  const query = config.params ?? null;
  const body = config.data ?? null;

  console.log(
    [
      `[API][REQ][${config.requestId ?? '-'}] ${method} ${url}`,
      // `headers:\n${toDebugJson(headers)}`,
      `query:\n${toDebugJson(query)}`,
      `body:\n${toDebugJson(body)}`,
    ].join('\n')
  );
}

function logApiResponse(response: AxiosResponse) {
  if (!isDebugLogEnabled()) {
    return;
  }

  const requestId = response.config.requestId ?? '-';
  const method = (response.config.method ?? 'GET').toUpperCase();
  const url = response.config.url ?? '';
  const query = response.config.params ?? null;
  const requestBody = response.config.data ?? null;

  // console.log(
  //   [
  //     `[API][RES][${requestId}] ${method} ${url} status=${response.status}`,
  //     `query:\n${toDebugJson(query)}`,
  //     `requestBody:\n${toDebugJson(requestBody)}`,
  //     `response:\n${toDebugJson(response.data ?? null)}`,
  //   ].join('\n')
  // );
}

function logApiError(error: any) {
  if (!isDebugLogEnabled()) {
    return;
  }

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
      `query:\n${toDebugJson(query)}`,
      `requestBody:\n${toDebugJson(requestBody)}`,
      `response:\n${toDebugJson(responseData)}`,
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
  const originalAccessToken = getAccessToken();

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

        if (getAccessToken() !== originalAccessToken) return null;
        await setAuthTokens(nextTokens);
        return resolveAccessToken(nextTokens);
      })
      .catch(() => {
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
      if (
        payload &&
        typeof payload === 'object' &&
        'code' in payload &&
        !isBusinessSuccess(payload.code)
      ) {
        const businessError = toBusinessError(response);

        if (isAuthExpiredBusinessCode(payload.code)) {
          await handleAuthExpired(response.config.headers.get('Authorization'));
          throw businessError;
        }

        if (!response.config.allowBusinessError) {
          showBusinessErrorToast(businessError.message);
          throw businessError;
        }
      }
      return response.data;
    },
    async (error) => {
      logApiError(error);
      const requestConfig = error.config as RetryableRequestConfig | undefined;

      if (
        error.response?.status === 401 &&
        requestConfig &&
        !requestConfig.skipAuth &&
        !requestConfig.skipAuthRefresh &&
        !requestConfig._retry &&
        AxiosHeaders.from(requestConfig.headers).get('Authorization') === getAccessToken()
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
          await handleAuthExpired(AxiosHeaders.from(requestConfig.headers).get('Authorization'));
          return Promise.reject(normalizeApiError(error));
        }

        await handleAuthExpired(AxiosHeaders.from(requestConfig.headers).get('Authorization'));
        return Promise.reject(normalizeApiError(error));
      }

      return Promise.reject(normalizeApiError(error));
    }
  );
}
