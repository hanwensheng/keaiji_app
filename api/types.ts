import type { AxiosRequestConfig } from 'axios';

/**
 * 应用运行环境枚举。
 */
export type AppEnv = 'development' | 'staging' | 'production';

/**
 * 认证 token 数据结构。
 */
export type AuthTokens = {
  accessToken?: string | null;
  refreshToken?: string | null;
};

/**
 * 认证信息持久化适配器。
 */
export type AuthStorageAdapter = {
  getTokens?: () => Promise<AuthTokens | null> | AuthTokens | null;
  setTokens?: (tokens: AuthTokens) => Promise<void> | void;
  clearTokens?: () => Promise<void> | void;
};

/**
 * 认证拦截器回调集合。
 */
export type AuthHandlers = {
  refreshAccessToken?: (
    refreshToken: string | null
  ) => Promise<AuthTokens | string | null> | AuthTokens | string | null;
  onAuthExpired?: (returnTo?: string) => Promise<void> | void;
};

/**
 * 扩展后的通用请求配置。
 */
export type ApiRequestConfig = AxiosRequestConfig & {
  skipAuth?: boolean;
  skipAuthRefresh?: boolean;
  allowBusinessError?: boolean;
  requestId?: string;
};

/**
 * WebSocket 客户端配置项。
 */
export type WebSocketClientOptions = {
  url?: string;
  path?: string;
  protocols?: string | string[];
  query?: Record<string, any>;
  withAuth?: boolean;
  authQueryKey?: string;
  autoConnect?: boolean;
  autoReconnect?: boolean;
  reconnectIntervalMs?: number;
  maxReconnectAttempts?: number;
  heartbeatIntervalMs?: number;
  heartbeatMessage?: any;
};

declare module 'axios' {
  interface AxiosRequestConfig {
    skipAuth?: boolean;
    skipAuthRefresh?: boolean;
    allowBusinessError?: boolean;
    requestId?: string;
  }
}
