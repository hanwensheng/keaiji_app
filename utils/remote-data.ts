export type RemoteDataObject = Record<string, unknown>;

export function parseRemoteNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== 'string') {
    return undefined;
  }

  const normalized = value
    .trim()
    .replace(/[,\s]/g, '')
    .replace(/[￥¥]/g, '')
    .replace(/元$/u, '');

  if (!normalized || !/^[+-]?\d+(\.\d+)?$/.test(normalized)) {
    return undefined;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function toSafeRemoteNumber(value: unknown, fallback = 0) {
  return parseRemoteNumber(value) ?? fallback;
}

export function readRemoteString(source: RemoteDataObject, keys: string[], fallback = '') {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return fallback;
}

export function readRemoteId(source: RemoteDataObject, keys: string[], fallback = '') {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }

  return fallback;
}

export function readRemoteNumber(source: RemoteDataObject, keys: string[]) {
  for (const key of keys) {
    const parsed = parseRemoteNumber(source[key]);

    if (parsed !== undefined) {
      return parsed;
    }
  }

  return undefined;
}

export function readRemoteBoolean(source: RemoteDataObject, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'number') {
      return value !== 0;
    }

    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();

      if (normalized === 'true' || normalized === '1') {
        return true;
      }

      if (normalized === 'false' || normalized === '0') {
        return false;
      }
    }
  }

  return undefined;
}

export function extractRemoteArray<T extends RemoteDataObject>(data: unknown) {
  if (Array.isArray(data)) {
    return data.filter((item): item is T => Boolean(item) && typeof item === 'object');
  }

  if (data && typeof data === 'object') {
    const container = data as RemoteDataObject;
    const listCandidate = container.records ?? container.rows ?? container.items ?? container.list ?? container.data;

    if (Array.isArray(listCandidate)) {
      return listCandidate.filter((item): item is T => Boolean(item) && typeof item === 'object');
    }
  }

  return [] as T[];
}

function parseRemoteTime(value: string) {
  const normalized = value.trim();
  const localDateTimeMatch = normalized.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/
  );

  if (localDateTimeMatch) {
    const [, year, month, day, hour = '0', minute = '0', second = '0'] = localDateTimeMatch;
    const timestamp = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second)
    ).getTime();

    return Number.isNaN(timestamp) ? undefined : timestamp;
  }

  const timestamp = Date.parse(normalized);
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

export function readRemoteIsoTime(source: RemoteDataObject, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      const timestamp = parseRemoteTime(value);

      if (timestamp !== undefined) {
        return new Date(timestamp).toISOString();
      }
    }
  }

  return undefined;
}

export function normalizeRemoteHttpUrl(value?: string | null) {
  const normalized = value?.trim();

  if (!normalized || !/^https?:\/\//i.test(normalized)) {
    return undefined;
  }

  return normalized;
}
