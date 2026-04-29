import {
  AxiosHeaders,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';

import { clearAuthTokens, getAccessToken, getAuthInterceptorHandlers, getRefreshToken, setAuthTokens } from './auth-storage';
import { apiEnv } from './env';
import { normalizeApiError } from './errors';
import type { AuthTokens } from './types';

type RetryableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

let refreshPromise: Promise<string | null> | null = null;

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

    return config;
  });

  instance.interceptors.response.use(
    (response) => response.data,
    async (error) => {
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
