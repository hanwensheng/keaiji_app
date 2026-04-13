import type { AppEnv } from './types';

const DEFAULT_API_TIMEOUT = 15000;
const DEFAULT_APP_ENV: AppEnv = __DEV__ ? 'development' : 'production';

function normalizeAppEnv(value?: string): AppEnv {
  if (value === 'development' || value === 'staging' || value === 'production') {
    return value;
  }

  return DEFAULT_APP_ENV;
}

function readStringEnv(name: string, fallback = ''): string {
  const value = process.env[name];

  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function readNumberEnv(name: string, fallback: number): number {
  const value = Number(readStringEnv(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function deriveWsBaseUrl(apiBaseUrl: string): string {
  if (!apiBaseUrl) {
    return '';
  }

  if (apiBaseUrl.startsWith('https://')) {
    return `wss://${apiBaseUrl.slice('https://'.length)}`;
  }

  if (apiBaseUrl.startsWith('http://')) {
    return `ws://${apiBaseUrl.slice('http://'.length)}`;
  }

  return apiBaseUrl;
}

export const apiEnv = {
  appEnv: normalizeAppEnv(readStringEnv('EXPO_PUBLIC_APP_ENV')),
  apiBaseUrl: readStringEnv('EXPO_PUBLIC_API_BASE_URL'),
  wsBaseUrl: readStringEnv('EXPO_PUBLIC_WS_BASE_URL'),
  apiTimeout: readNumberEnv('EXPO_PUBLIC_API_TIMEOUT', DEFAULT_API_TIMEOUT),
};

if (!apiEnv.wsBaseUrl) {
  apiEnv.wsBaseUrl = deriveWsBaseUrl(apiEnv.apiBaseUrl);
}

export function ensureApiBaseUrl() {
  if (!apiEnv.apiBaseUrl) {
    throw new Error('Missing EXPO_PUBLIC_API_BASE_URL in your env file.');
  }
}

export function ensureWsBaseUrl() {
  if (!apiEnv.wsBaseUrl) {
    throw new Error('Missing EXPO_PUBLIC_WS_BASE_URL in your env file.');
  }
}
