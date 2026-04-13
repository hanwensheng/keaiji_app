import type { AuthHandlers, AuthStorageAdapter, AuthTokens } from './types';

const initialTokens: Required<AuthTokens> = {
  accessToken: null,
  refreshToken: null,
};

let tokens: Required<AuthTokens> = { ...initialTokens };
let storageAdapter: AuthStorageAdapter | null = null;
let authHandlers: AuthHandlers = {};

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

export function registerAuthInterceptorHandlers(handlers: AuthHandlers) {
  authHandlers = handlers;
}

export function getAuthInterceptorHandlers() {
  return authHandlers;
}

export function getAccessToken() {
  return tokens.accessToken;
}

export function getRefreshToken() {
  return tokens.refreshToken;
}

export function getAuthTokens() {
  return { ...tokens };
}

export async function setAuthTokens(nextTokens: AuthTokens) {
  tokens = {
    accessToken: nextTokens.accessToken ?? null,
    refreshToken: nextTokens.refreshToken ?? tokens.refreshToken ?? null,
  };

  await storageAdapter?.setTokens?.(getAuthTokens());
}

export async function clearAuthTokens() {
  tokens = { ...initialTokens };
  await storageAdapter?.clearTokens?.();
}
