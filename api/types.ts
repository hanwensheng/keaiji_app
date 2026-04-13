import type { AxiosRequestConfig } from 'axios';

export type AppEnv = 'development' | 'staging' | 'production';

export type AuthTokens = {
  accessToken?: string | null;
  refreshToken?: string | null;
};

export type AuthStorageAdapter = {
  getTokens?: () => Promise<AuthTokens | null> | AuthTokens | null;
  setTokens?: (tokens: AuthTokens) => Promise<void> | void;
  clearTokens?: () => Promise<void> | void;
};

export type AuthHandlers = {
  refreshAccessToken?: (
    refreshToken: string | null
  ) => Promise<AuthTokens | string | null> | AuthTokens | string | null;
  onAuthExpired?: () => Promise<void> | void;
};

export type ApiRequestConfig = AxiosRequestConfig & {
  skipAuth?: boolean;
  skipAuthRefresh?: boolean;
  requestId?: string;
};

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
    requestId?: string;
  }
}
