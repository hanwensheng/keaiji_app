import type { AppEnv } from './types';

const DEFAULT_API_TIMEOUT = 15000;
const DEFAULT_APP_ENV: AppEnv = __DEV__ ? 'development' : 'production';
const DEFAULT_API_BASE_URL = 'https://api.zhonghantong.vip/api';
const DEFAULT_WS_BASE_URL = 'wss://api.zhonghantong.vip/ws';

/**
 * 规范化应用环境变量值。
 */
function normalizeAppEnv(value?: string): AppEnv {
  if (value === 'development' || value === 'staging' || value === 'production') {
    return value;
  }

  return DEFAULT_APP_ENV;
}

/**
 * 读取字符串环境变量，并处理空值与默认值。
 */
function readStringEnv(name: string, fallback = ''): string {
  const value = {
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
    EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
    EXPO_PUBLIC_WS_BASE_URL: process.env.EXPO_PUBLIC_WS_BASE_URL,
    EXPO_PUBLIC_API_TIMEOUT: process.env.EXPO_PUBLIC_API_TIMEOUT,
    EXPO_PUBLIC_DEBUG_LOGS: process.env.EXPO_PUBLIC_DEBUG_LOGS,
    EXPO_PUBLIC_CASE3D_TRACE: process.env.EXPO_PUBLIC_CASE3D_TRACE,
  }[name];

  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * 读取数值环境变量，并在非法时回退到默认值。
 */
function readNumberEnv(name: string, fallback: number): number {
  const value = Number(readStringEnv(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * 读取布尔环境变量。开发模式默认开启调试日志，正式/预览包需要显式配置。
 */
function readBooleanEnv(name: string, fallback: boolean): boolean {
  const value = readStringEnv(name).toLowerCase();

  if (['1', 'true', 'yes', 'on'].includes(value)) {
    return true;
  }

  if (['0', 'false', 'no', 'off'].includes(value)) {
    return false;
  }

  return fallback;
}

/**
 * 根据 HTTP API 地址推导 WebSocket 基础地址。
 */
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

/**
 * 项目运行时使用的 API 环境配置。
 */
export const apiEnv = {
  appEnv: normalizeAppEnv(readStringEnv('EXPO_PUBLIC_APP_ENV')),
  apiBaseUrl: readStringEnv('EXPO_PUBLIC_API_BASE_URL', DEFAULT_API_BASE_URL),
  wsBaseUrl: readStringEnv('EXPO_PUBLIC_WS_BASE_URL', DEFAULT_WS_BASE_URL),
  apiTimeout: readNumberEnv('EXPO_PUBLIC_API_TIMEOUT', DEFAULT_API_TIMEOUT),
  debugLogs: readBooleanEnv('EXPO_PUBLIC_DEBUG_LOGS', __DEV__),
  /**
   * 3D 预览追踪日志开关（下载队列 / 纹理处理 / 运行时分段耗时）。
   * 未配置时跟随 __DEV__；排查非 3D 问题时设为 0 即可让这批打印一行都不输出。
   * 取值范围：1/true/yes/on 开启，0/false/no/off 关闭。
   */
  case3dTrace: readBooleanEnv('EXPO_PUBLIC_CASE3D_TRACE', __DEV__),
};

if (!apiEnv.wsBaseUrl) {
  apiEnv.wsBaseUrl = deriveWsBaseUrl(apiEnv.apiBaseUrl);
}

/**
 * 确保 API 地址已正确配置。
 */
export function ensureApiBaseUrl() {
  if (!apiEnv.apiBaseUrl) {
    throw new Error('Missing EXPO_PUBLIC_API_BASE_URL in your env file.');
  }
}

/**
 * 确保 WebSocket 地址已正确配置。
 */
export function ensureWsBaseUrl() {
  if (!apiEnv.wsBaseUrl) {
    throw new Error('Missing EXPO_PUBLIC_WS_BASE_URL in your env file.');
  }
}
