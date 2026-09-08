import * as FileSystem from 'expo-file-system/legacy';

import { debugLog } from '@/api';
import { IS_WEB } from '@/utils/file-system';

const MODEL_CACHE_DIR = 'app-cache/model-assets';
const MAX_CONCURRENT_MODEL_DOWNLOADS = 1;
const MAX_MODEL_CACHE_BYTES = 700 * 1024 * 1024;
const MODEL_CACHE_TRIM_TARGET_BYTES = 560 * 1024 * 1024;
const NORMAL_MODEL_DOWNLOAD_DELAY_MS = 2500;
// 单个资源下载超时窗口。downloadAsync 底层(OkHttp/NSURLSession)在弱网下可能长时间挂起,
// 曾导致 resolve 无限等待(上游再叠 resolve 层超时兜底)。这里通过 createDownloadResumable
// + cancelAsync 真正取消,避免下载线程被永久占用阻塞队列中的其它模型。
const MODEL_DOWNLOAD_TIMEOUT_MS = 30000;
const inflightModelDownloads = new Map<string, Promise<string>>();
const pendingModelDownloadTasks: (() => void)[] = [];
let activeModelDownloadCount = 0;
let normalModelDownloadTimer: ReturnType<typeof setTimeout> | null = null;

type ModelCacheStrategy = 'fast' | 'cache-first' | 'smart';
type ModelCacheResourceKind = 'model' | 'image';

type ResolveCachedModelUriOptions = {
  strategy?: ModelCacheStrategy;
  priority?: 'high' | 'normal';
  resourceKind?: ModelCacheResourceKind;
};

function getModelCacheDirectoryUri() {
  if (IS_WEB || !FileSystem.documentDirectory) {
    return '';
  }

  return `${FileSystem.documentDirectory}${MODEL_CACHE_DIR}/`;
}

type DeviceModelAssetSource = {
  iconUri?: string;
  caseBaseImageUri?: string;
  caseBackImageUri?: string;
  caseLineImageUri?: string;
  caseRingImageUri?: string;
  caseKnifeImageUri?: string;
  caseKnifeRingImageUri?: string;
  caseMaskImageUri?: string;
  caseModelGlbUri?: string;
};

function isRemoteModelUri(uri: string) {
  return /^https?:\/\//i.test(uri);
}

function getModelExtension(uri: string, resourceKind: ModelCacheResourceKind = 'model') {
  const normalized = uri.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';
  const match = normalized.match(/\.(glb|gltf|fbx|obj|stl|png|jpe?g|webp|gif|avif|svg|tiff?|heic|heif)$/);

  return match?.[0] ?? (resourceKind === 'image' ? '.png' : '.glb');
}

function hashString(value: string) {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
}

function getModelCacheFileUri(uri: string, resourceKind: ModelCacheResourceKind = 'model') {
  const cacheDirectoryUri = getModelCacheDirectoryUri();

  if (!cacheDirectoryUri) {
    return '';
  }

  return `${cacheDirectoryUri}${hashString(uri)}${getModelExtension(uri, resourceKind)}`;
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

async function getExistingCachedModelUri(uri: string, resourceKind: ModelCacheResourceKind = 'model') {
  const targetUri = getModelCacheFileUri(uri, resourceKind);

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

async function trimModelCacheIfNeeded() {
  const cacheDirectoryUri = getModelCacheDirectoryUri();

  if (!cacheDirectoryUri) {
    return;
  }

  try {
    const fileNames = await FileSystem.readDirectoryAsync(cacheDirectoryUri);
    const fileInfos = (
      await Promise.all(
        fileNames
          .filter((fileName) => !fileName.endsWith('.download'))
          .map(async (fileName) => {
            const uri = `${cacheDirectoryUri}${fileName}`;
            const info = await FileSystem.getInfoAsync(uri, { md5: false });

            return info.exists && !info.isDirectory
              ? {
                  uri,
                  size: info.size ?? 0,
                  modificationTime: info.modificationTime ?? 0,
                }
              : null;
          })
      )
    ).filter((item): item is { uri: string; size: number; modificationTime: number } => Boolean(item));
    let totalBytes = fileInfos.reduce((sum, item) => sum + item.size, 0);

    if (totalBytes <= MAX_MODEL_CACHE_BYTES) {
      return;
    }

    for (const item of fileInfos.sort((left, right) => left.modificationTime - right.modificationTime)) {
      await deleteFileIfExists(item.uri);
      totalBytes -= item.size;

      if (totalBytes <= MODEL_CACHE_TRIM_TARGET_BYTES) {
        break;
      }
    }
  } catch {
    debugLog('model-cache', 'trim failed', {}, 'warn');
  }
}

// cancelAsync 之后 native 通常会让 downloadAsync settle(返回 undefined),
// 但为防御极端情况下取消也未 settle,再多给一段尾部时间硬回退,保证绝对有界。
const MODEL_DOWNLOAD_CANCEL_SETTLE_MS = 10000;

/**
 * 带超时的可取消下载。expo legacy downloadAsync 无法取消,弱网挂起会永久占用
 * 下载队列;改用 DownloadResumable(支持 cancelAsync),超时后取消并清理半成品。
 * @returns 是否成功(2xx/3xx 且未超时)。
 */
async function downloadModelFileWithTimeout(
  uri: string,
  targetUri: string,
  headers?: Record<string, string>
) {
  const task = FileSystem.createDownloadResumable(uri, targetUri, headers ? { headers } : undefined);
  let hardStopTimer: ReturnType<typeof setTimeout> | null = null;
  const cancelTimer = setTimeout(() => {
    void task.cancelAsync().catch(() => undefined);
  }, MODEL_DOWNLOAD_TIMEOUT_MS);
  const hardStop = new Promise<null>((resolve) => {
    hardStopTimer = setTimeout(
      () => resolve(null),
      MODEL_DOWNLOAD_TIMEOUT_MS + MODEL_DOWNLOAD_CANCEL_SETTLE_MS
    );
  });

  try {
    const result = await Promise.race([task.downloadAsync(), hardStop]);
    if (!result) {
      return false;
    }
    return result.status >= 200 && result.status < 400;
  } catch {
    return false;
  } finally {
    clearTimeout(cancelTimer);
    if (hardStopTimer) {
      clearTimeout(hardStopTimer);
    }
  }
}

async function downloadModelToCache(uri: string, resourceKind: ModelCacheResourceKind = 'model') {
  const startedAt = Date.now();

  if (IS_WEB || !isRemoteModelUri(uri)) {
    return uri;
  }

  const existingUri = await getExistingCachedModelUri(uri, resourceKind);

  if (existingUri) {
    // debugLog('model-cache', 'download skipped cached', { uri, cachedUri: existingUri });
    return existingUri;
  }

  const cacheDirectoryUri = await ensureModelCacheDirectory();
  const targetUri = getModelCacheFileUri(uri, resourceKind);

  if (!cacheDirectoryUri || !targetUri) {
    return uri;
  }

  const tempUri = `${targetUri}.download`;

  try {
    await deleteFileIfExists(tempUri);
    // 图片资源未下发 Cache-Control 时,okhttp 会按 Last-Modified 走启发式缓存,
    // 同 URL 的重新下载仍可能拿到更新前的旧图(如线稿图换图未换 URL)。对图片
    // 追加时间戳参数使缓存 key 失效,配合 no-cache 请求头,确保下载内容始终
    // 来自服务器最新资源。GLB 模型体积大且靠 URL 版本化更新,保留 HTTP 缓存
    // 以节省重复下载流量。
    const bustCache = resourceKind === 'image';
    const downloadUri = bustCache
      ? `${uri}${uri.includes('?') ? '&' : '?'}t=${Date.now()}`
      : uri;
    const downloaded = await downloadModelFileWithTimeout(
      downloadUri,
      tempUri,
      bustCache ? { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' } : undefined
    );
    if (!downloaded) {
      // 超时/失败:清理半成品后回退远端 URL(WebView 直连渲染或稍后重试),不阻塞流程。
      await deleteFileIfExists(tempUri);
      return uri;
    }
    await deleteFileIfExists(targetUri);
    await FileSystem.moveAsync({
      from: tempUri,
      to: targetUri,
    });
    void trimModelCacheIfNeeded();

    debugLog('model-cache', 'downloaded', { uri, cachedUri: targetUri, resourceKind, durationMs: Date.now() - startedAt });

    return targetUri;
  } catch {
    await deleteFileIfExists(tempUri);
    // debugLog('model-cache', 'download failed', { uri, durationMs: Date.now() - startedAt }, 'warn');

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

function getInflightModelDownloadKey(uri: string, resourceKind: ModelCacheResourceKind = 'model') {
  return `${resourceKind}:${uri}`;
}

function enqueueModelDownload(uri: string, priority: 'high' | 'normal', resourceKind: ModelCacheResourceKind = 'model') {
  return new Promise<string>((resolve, reject) => {
    const runTask = () => {
      downloadModelToCache(uri, resourceKind)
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

export function resolveCachedModelFileUri(
  uri: string,
  priority: 'high' | 'normal' = 'normal',
  resourceKind: ModelCacheResourceKind = 'model'
) {
  if (IS_WEB || !isRemoteModelUri(uri)) {
    return Promise.resolve(uri);
  }

  const inflightKey = getInflightModelDownloadKey(uri, resourceKind);

  if (!inflightModelDownloads.has(inflightKey)) {
    const downloadPromise = enqueueModelDownload(uri, priority, resourceKind).finally(() => {
      inflightModelDownloads.delete(inflightKey);
    });

    inflightModelDownloads.set(inflightKey, downloadPromise);
  }

  return inflightModelDownloads.get(inflightKey) ?? Promise.resolve(uri);
}

export async function refreshCachedModelUri(
  uri?: string | null,
  priority: 'high' | 'normal' = 'high',
  resourceKind: ModelCacheResourceKind = 'model'
) {
  const normalizedUri = uri?.trim();

  if (!normalizedUri || IS_WEB || !isRemoteModelUri(normalizedUri)) {
    return normalizedUri ?? '';
  }

  const inflightKey = getInflightModelDownloadKey(normalizedUri, resourceKind);
  const currentInflightDownload = inflightModelDownloads.get(inflightKey);

  if (currentInflightDownload) {
    await currentInflightDownload.catch(() => normalizedUri);
  }

  inflightModelDownloads.delete(inflightKey);
  await deleteFileIfExists(getModelCacheFileUri(normalizedUri, resourceKind));

  return resolveCachedModelFileUri(normalizedUri, priority, resourceKind);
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
  const resourceKind = options?.resourceKind ?? 'model';

  if (!normalizedUri) {
    return Promise.resolve('');
  }

  if (IS_WEB || !isRemoteModelUri(normalizedUri)) {
    return Promise.resolve(normalizedUri);
  }

  return getExistingCachedModelUri(normalizedUri, resourceKind)
    .then((cachedUri) => {
      if (cachedUri) {
        // debugLog('model-cache', 'hit', { uri: normalizedUri, cachedUri, strategy });
        return cachedUri;
      }

      if (strategy === 'fast') {
        // debugLog('model-cache', 'fast miss render remote', { uri: normalizedUri });
        void resolveCachedModelFileUri(normalizedUri, priority, resourceKind).catch(() => normalizedUri);
        return normalizedUri;
      }

      // debugLog('model-cache', 'miss', { uri: normalizedUri, strategy, priority });
      return resolveCachedModelFileUri(normalizedUri, priority, resourceKind).catch(() => normalizedUri);
    })
    .catch(() => {
      // debugLog('model-cache', 'lookup failed', { uri: normalizedUri, strategy }, 'warn');
      if (strategy === 'fast') {
        void resolveCachedModelFileUri(normalizedUri, priority, resourceKind).catch(() => normalizedUri);
        return normalizedUri;
      }

      return resolveCachedModelFileUri(normalizedUri, priority, resourceKind).catch(() => normalizedUri);
    });
}

export async function prefetchModelUris(
  uris: (string | undefined | null)[],
  priority: 'high' | 'normal' = 'normal',
  resourceKind: ModelCacheResourceKind = 'model'
) {
  const uniqueUris = Array.from(
    new Set(
      uris
        .map((uri) => uri?.trim())
        .filter((uri): uri is string => Boolean(uri))
    )
  );

  await Promise.all(uniqueUris.map((uri) => resolveCachedModelFileUri(uri, priority, resourceKind).catch(() => uri)));
}

export function getDeviceModelAssetUris(model?: DeviceModelAssetSource | null) {
  if (!model) {
    return [];
  }

  return [
    model.iconUri,
    model.caseBaseImageUri,
    model.caseBackImageUri,
    model.caseLineImageUri,
    model.caseRingImageUri,
    model.caseKnifeImageUri,
    model.caseKnifeRingImageUri,
    model.caseMaskImageUri,
    model.caseModelGlbUri,
  ];
}

export function resolveCachedDeviceAssetUri(uri?: string | null, options?: ResolveCachedModelUriOptions) {
  return resolveCachedModelUri(uri, { ...options, resourceKind: options?.resourceKind ?? 'image' });
}

export async function prefetchDeviceModelAssets(
  model?: DeviceModelAssetSource | null,
  priority: 'high' | 'normal' = 'high'
) {
  const modelUris = [model?.caseModelGlbUri];
  const imageUris = getDeviceModelAssetUris(model).filter((uri) => uri !== model?.caseModelGlbUri);

  await Promise.all([
    prefetchModelUris(modelUris, priority, 'model'),
    prefetchModelUris(imageUris, priority, 'image'),
  ]);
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
