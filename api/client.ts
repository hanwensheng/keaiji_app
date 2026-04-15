import axios from 'axios';

import { ensureApiBaseUrl, apiEnv } from './env';
import { applyHttpInterceptors } from './interceptors';
import type { ApiRequestConfig } from './types';

/**
 * 应用全局复用的 axios 实例。
 */
const apiClient = axios.create({
  baseURL: apiEnv.apiBaseUrl,
  timeout: apiEnv.apiTimeout,
});

applyHttpInterceptors(apiClient);

export { apiClient };

/**
 * 统一 HTTP 请求入口，屏蔽底层 axios 细节。
 */
export const http = {
  /**
   * 发起任意方法的请求。
   */
  request<TResponse = any>(config: ApiRequestConfig) {
    ensureApiBaseUrl();
    return apiClient.request<TResponse, TResponse>(config);
  },

  /**
   * 发起 GET 请求。
   */
  get<TResponse = any>(url: string, config?: ApiRequestConfig) {
    ensureApiBaseUrl();
    return apiClient.get<TResponse, TResponse>(url, config);
  },

  /**
   * 发起 DELETE 请求。
   */
  delete<TResponse = any>(url: string, config?: ApiRequestConfig) {
    ensureApiBaseUrl();
    return apiClient.delete<TResponse, TResponse>(url, config);
  },

  /**
   * 发起 POST 请求。
   */
  post<TResponse = any>(
    url: string,
    data?: any,
    config?: ApiRequestConfig
  ) {
    ensureApiBaseUrl();
    return apiClient.post<TResponse, TResponse>(url, data, config);
  },

  /**
   * 发起 PUT 请求。
   */
  put<TResponse = any>(
    url: string,
    data?: any,
    config?: ApiRequestConfig
  ) {
    ensureApiBaseUrl();
    return apiClient.put<TResponse, TResponse>(url, data, config);
  },

  /**
   * 发起 PATCH 请求。
   */
  patch<TResponse = any>(
    url: string,
    data?: any,
    config?: ApiRequestConfig
  ) {
    ensureApiBaseUrl();
    return apiClient.patch<TResponse, TResponse>(url, data, config);
  },
};
