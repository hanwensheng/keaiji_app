import AsyncStorage from '@react-native-async-storage/async-storage';

import { configureAuthStorage } from './auth-storage';
import type { AuthTokens } from './types';

const AUTH_TOKENS_STORAGE_KEY = 'auth.tokens.v1';

let initializePromise: Promise<void> | null = null;

function normalizeAuthTokens(input: unknown): AuthTokens | null {
  if (!input || typeof input !== 'object') {
    return null;
  }

  const source = input as Record<string, unknown>;
  const accessToken = typeof source.accessToken === 'string' ? source.accessToken : null;
  const refreshToken = typeof source.refreshToken === 'string' ? source.refreshToken : null;

  if (!accessToken && !refreshToken) {
    return null;
  }

  return {
    accessToken,
    refreshToken,
  };
}

/**
 * 初始化接口层认证会话，将 token 与 AsyncStorage 绑定。
 */
export function initializeAuthSession() {
  if (!initializePromise) {
    initializePromise = configureAuthStorage({
      async getTokens() {
        const raw = await AsyncStorage.getItem(AUTH_TOKENS_STORAGE_KEY);

        if (!raw) {
          return null;
        }

        try {
          return normalizeAuthTokens(JSON.parse(raw));
        } catch {
          return null;
        }
      },
      async setTokens(tokens) {
        await AsyncStorage.setItem(AUTH_TOKENS_STORAGE_KEY, JSON.stringify(tokens));
      },
      async clearTokens() {
        await AsyncStorage.removeItem(AUTH_TOKENS_STORAGE_KEY);
      },
    });
  }

  return initializePromise;
}
