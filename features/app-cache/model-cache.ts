import * as FileSystem from 'expo-file-system/legacy';

import { debugLog } from '@/api';
import { IS_WEB } from '@/utils/file-system';

const MODEL_CACHE_DIR = 'app-cache/model-assets';
const MAX_CONCURRENT_MODEL_DOWNLOADS = 1;
const NORMAL_MODEL_DOWNLOAD_DELAY_MS = 2500;
const inflightModelDownloads = new Map<string, Promise<string>>();
const pendingModelDownloadTasks: Array<() => void> = [];
let activeModelDownloadCount = 0;
let normalModelDownloadTimer: ReturnType<typeof setTimeout> | null = null;

type ModelCacheStrategy = 'fast' | 'cache-first' | 'smart';

type ResolveCachedModelUriOptions = {
  strategy?: ModelCacheStrategy;
  priority?: 'high' | 'normal';
};

function getModelCacheDirectoryUri() {
  if (IS_WEB || !FileSystem.documentDirectory) {
    return '';
  }

  return `${FileSystem.documentDirectory}${MODEL_CACHE_DIR}/`;
}

function isRemoteModelUri(uri: string) {
  return /^https?:\/\//i.test(uri);
}

function getModelExtension(uri: string) {
  const normalized = uri.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';
  const match = normalized.match(/\.(glb|gltf|fbx|obj|stl)$/);

  return match?.[0] ?? '.glb';
}

function hashString(value: string) {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
}

function getModelCacheFileUri(uri: string) {
  const cacheDirectoryUri = getModelCacheDirectoryUri();

  if (!cacheDirectoryUri) {
    return '';
  }

  return `${cacheDirectoryUri}${hashString(uri)}${getModelExtension(uri)}`;
}

async function ensureModelCacheDirectory() {
  const cacheDirectoryUri = getModelCacheDirectoryUri();

  if (!cacheDirectoryUri) {
    return '';
  }

  const info = await FileSystem.getInfoAsync(cacheDirectoryUri);

  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(cacheDirectoryUri, { intermediates: true });
  }

  return cacheDirectoryUri;
}

async function getExistingCachedModelUri(uri: string) {
  const targetUri = getModelCacheFileUri(uri);

  if (!targetUri) {
    return '';
  }

  const info = await FileSystem.getInfoAsync(targetUri);

  return info.exists && !info.isDirectory && (info.size ?? 0) > 0 ? targetUri : '';
}

async function deleteFileIfExists(uri: string) {
  try {
    const info = await FileSystem.getInfoAsync(uri);

    if (info.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  } catch {}
}

async function downloadModelToCache(uri: string) {
  const startedAt = Date.now();

  if (IS_WEB || !isRemoteModelUri(uri)) {
    return uri;
  }

  const existingUri = await getExistingCachedModelUri(uri);

  if (existingUri) {
    debugLog('model-cache', 'download skipped cached', { uri, cachedUri: existingUri });
    return existingUri;
  }

  const cacheDirectoryUri = await ensureModelCacheDirectory();
  const targetUri = getModelCacheFileUri(uri);

  if (!cacheDirectoryUri || !targetUri) {
    return uri;
  }

  const tempUri = `${targetUri}.download`;

  try {
    await deleteFileIfExists(tempUri);
    await FileSystem.downloadAsync(uri, tempUri);
    await deleteFileIfExists(targetUri);
    await FileSystem.moveAsync({
      from: tempUri,
      to: targetUri,
    });

    debugLog('model-cache', 'downloaded', { uri, cachedUri: targetUri, durationMs: Date.now() - startedAt });

    return targetUri;
  } catch {
    await deleteFileIfExists(tempUri);
    debugLog('model-cache', 'download failed', { uri, durationMs: Date.now() - startedAt }, 'warn');

    return uri;
  }
}

function runNextModelDownload() {
  if (normalModelDownloadTimer) {
    clearTimeout(normalModelDownloadTimer);
    normalModelDownloadTimer = null;
  }

  if (activeModelDownloadCount >= MAX_CONCURRENT_MODEL_DOWNLOADS) {
    return;
  }

  const nextTask = pendingModelDownloadTasks.shift();

  if (!nextTask) {
    return;
  }

  activeModelDownloadCount += 1;
  nextTask();
}

function scheduleNormalModelDownload() {
  if (normalModelDownloadTimer) {
    return;
  }

  normalModelDownloadTimer = setTimeout(() => {
    normalModelDownloadTimer = null;
    runNextModelDownload();
  }, NORMAL_MODEL_DOWNLOAD_DELAY_MS);
}

function enqueueModelDownload(uri: string, priority: 'high' | 'normal') {
  return new Promise<string>((resolve, reject) => {
    const runTask = () => {
      downloadModelToCache(uri)
        .then(resolve, reject)
        .finally(() => {
          activeModelDownloadCount = Math.max(0, activeModelDownloadCount - 1);
          runNextModelDownload();
        });
    };

    if (priority === 'high') {
      pendingModelDownloadTasks.unshift(runTask);
      runNextModelDownload();
    } else {
      pendingModelDownloadTasks.push(runTask);
      scheduleNormalModelDownload();
    }
  });
}

export function getModelCacheReadAccessUri() {
  return getModelCacheDirectoryUri();
}

export function resolveCachedModelFileUri(uri: string, priority: 'high' | 'normal' = 'normal') {
  if (IS_WEB || !isRemoteModelUri(uri)) {
    return Promise.resolve(uri);
  }

  if (!inflightModelDownloads.has(uri)) {
    const downloadPromise = enqueueModelDownload(uri, priority).finally(() => {
      inflightModelDownloads.delete(uri);
    });

    inflightModelDownloads.set(uri, downloadPromise);
  }

  return inflightModelDownloads.get(uri) ?? Promise.resolve(uri);
}

export function getCachedModelUriSnapshot(uri?: string | null) {
  const normalizedUri = uri?.trim();

  if (!normalizedUri || IS_WEB || !isRemoteModelUri(normalizedUri)) {
    return normalizedUri ?? '';
  }

  void resolveCachedModelFileUri(normalizedUri);

  return normalizedUri;
}

export function resolveCachedModelUriFast(uri?: string | null) {
  return resolveCachedModelUri(uri, { strategy: 'fast' });
}

export function resolveCachedModelUri(uri?: string | null, options?: ResolveCachedModelUriOptions) {
  const normalizedUri = uri?.trim();
  const strategy = options?.strategy ?? 'cache-first';
  const priority = options?.priority ?? (strategy === 'fast' ? 'normal' : 'high');

  if (!normalizedUri) {
    return Promise.resolve('');
  }

  if (IS_WEB || !isRemoteModelUri(normalizedUri)) {
    return Promise.resolve(normalizedUri);
  }

  return getExistingCachedModelUri(normalizedUri)
    .then((cachedUri) => {
      if (cachedUri) {
        debugLog('model-cache', 'hit', { uri: normalizedUri, cachedUri, strategy });
        return cachedUri;
      }

      if (strategy === 'fast') {
        debugLog('model-cache', 'fast miss render remote', { uri: normalizedUri });
        void resolveCachedModelFileUri(normalizedUri, priority).catch(() => normalizedUri);
        return normalizedUri;
      }

      debugLog('model-cache', 'miss', { uri: normalizedUri, strategy, priority });
      return resolveCachedModelFileUri(normalizedUri, priority).catch(() => normalizedUri);
    })
    .catch(() => {
      debugLog('model-cache', 'lookup failed', { uri: normalizedUri, strategy }, 'warn');
      if (strategy === 'fast') {
        void resolveCachedModelFileUri(normalizedUri, priority).catch(() => normalizedUri);
        return normalizedUri;
      }

      return resolveCachedModelFileUri(normalizedUri, priority).catch(() => normalizedUri);
    });
}

export async function prefetchModelUris(uris: Array<string | undefined | null>, priority: 'high' | 'normal' = 'normal') {
  const uniqueUris = Array.from(
    new Set(
      uris
        .map((uri) => uri?.trim())
        .filter((uri): uri is string => Boolean(uri))
    )
  );

  await Promise.all(uniqueUris.map((uri) => resolveCachedModelFileUri(uri, priority).catch(() => uri)));
}

export async function clearModelCache() {
  inflightModelDownloads.clear();
  pendingModelDownloadTasks.splice(0, pendingModelDownloadTasks.length);
  activeModelDownloadCount = 0;
  if (normalModelDownloadTimer) {
    clearTimeout(normalModelDownloadTimer);
    normalModelDownloadTimer = null;
  }

  const cacheDirectoryUri = getModelCacheDirectoryUri();

  if (!cacheDirectoryUri) {
    return;
  }

  await FileSystem.deleteAsync(cacheDirectoryUri, { idempotent: true });
}
