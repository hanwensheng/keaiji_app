import axios from 'axios';

import { ensureApiBaseUrl, apiEnv } from './env';
import { applyHttpInterceptors } from './interceptors';
import type { ApiRequestConfig } from './types';

const apiClient = axios.create({
  baseURL: apiEnv.apiBaseUrl,
  timeout: apiEnv.apiTimeout,
});

applyHttpInterceptors(apiClient);

export { apiClient };

export const http = {
  request<TResponse = any>(config: ApiRequestConfig) {
    ensureApiBaseUrl();
    return apiClient.request<TResponse, TResponse>(config);
  },

  get<TResponse = any>(url: string, config?: ApiRequestConfig) {
    ensureApiBaseUrl();
    return apiClient.get<TResponse, TResponse>(url, config);
  },

  delete<TResponse = any>(url: string, config?: ApiRequestConfig) {
    ensureApiBaseUrl();
    return apiClient.delete<TResponse, TResponse>(url, config);
  },

  post<TResponse = any>(
    url: string,
    data?: any,
    config?: ApiRequestConfig
  ) {
    ensureApiBaseUrl();
    return apiClient.post<TResponse, TResponse>(url, data, config);
  },

  put<TResponse = any>(
    url: string,
    data?: any,
    config?: ApiRequestConfig
  ) {
    ensureApiBaseUrl();
    return apiClient.put<TResponse, TResponse>(url, data, config);
  },

  patch<TResponse = any>(
    url: string,
    data?: any,
    config?: ApiRequestConfig
  ) {
    ensureApiBaseUrl();
    return apiClient.patch<TResponse, TResponse>(url, data, config);
  },
};
