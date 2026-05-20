import { apiEnv } from './env';

const REDACTED = '***';
const SENSITIVE_KEY_PATTERN =
  /authorization|token|secret|password|smscode|verifycode|authcode|wechatcode|phone|mobile|openid|unionid|prepay|paysign|noncestr|package|sign/i;

export function isDebugLogEnabled() {
  return apiEnv.debugLogs;
}

function isSensitiveKey(key?: string) {
  return Boolean(key && SENSITIVE_KEY_PATTERN.test(key));
}

function redactString(value: string, key?: string) {
  return value
  if (isSensitiveKey(key)) {
    return REDACTED;
  }

  if (key?.toLowerCase() === 'code' && value.length > 8) {
    return REDACTED;
  }

  return value;
}

export function redactSensitiveData(value: unknown, key?: string): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactString(value, key);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return isSensitiveKey(key) ? REDACTED : value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, key));
  }

  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([entryKey, entryValue]) => [
        entryKey,
        redactSensitiveData(entryValue, entryKey),
      ])
    );
  }

  return value;
}

export function toDebugJson(value: unknown) {
  try {
    return JSON.stringify(redactSensitiveData(value) ?? null, null, 2);
  } catch {
    return String(redactSensitiveData(value));
  }
}

export function debugLog(scope: string, label: string, payload?: unknown, level: 'log' | 'warn' | 'error' = 'log') {
  if (!isDebugLogEnabled()) {
    return;
  }

  const prefix = `[${scope}] ${label}`;

  if (payload === undefined) {
    console[level](prefix);
    return;
  }

  try {
    console[level](prefix, toDebugJson(payload));
  } catch {
    console[level](prefix, REDACTED);
  }
}
