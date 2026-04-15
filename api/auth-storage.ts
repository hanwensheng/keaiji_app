import type { AuthHandlers, AuthStorageAdapter, AuthTokens } from './types';

const initialTokens: Required<AuthTokens> = {
  accessToken: null,
  refreshToken: null,
};

let tokens: Required<AuthTokens> = { ...initialTokens };
let storageAdapter: AuthStorageAdapter | null = null;
let authHandlers: AuthHandlers = {};

/**
 * 配置认证信息持久化适配器，并初始化本地 token。
 */
export async function configureAuthStorage(adapter: AuthStorageAdapter) {
  storageAdapter = adapter;

  const persisted = await adapter.getTokens?.();
  if (persisted) {
    tokens = {
      accessToken: persisted.accessToken ?? null,
      refreshToken: persisted.refreshToken ?? null,
    };
  }
}

/**
 * 注册鉴权拦截器在刷新 token 和登录失效时使用的回调。
 */
export function registerAuthInterceptorHandlers(handlers: AuthHandlers) {
  authHandlers = handlers;
}

/**
 * 获取当前鉴权回调集合。
 */
export function getAuthInterceptorHandlers() {
  return authHandlers;
}

/**
 * 获取当前访问 token。
 */
export function getAccessToken() {
  return tokens.accessToken;
}

/**
 * 获取当前刷新 token。
 */
export function getRefreshToken() {
  return tokens.refreshToken;
}

/**
 * 获取完整 token 快照。
 */
export function getAuthTokens() {
  return { ...tokens };
}

/**
 * 更新并持久化 token。
 */
export async function setAuthTokens(nextTokens: AuthTokens) {
  tokens = {
    accessToken: nextTokens.accessToken ?? null,
    refreshToken: nextTokens.refreshToken ?? tokens.refreshToken ?? null,
  };

  await storageAdapter?.setTokens?.(getAuthTokens());
}

/**
 * 清空内存与持久化中的 token。
 */
export async function clearAuthTokens() {
  tokens = { ...initialTokens };
  await storageAdapter?.clearTokens?.();
}
