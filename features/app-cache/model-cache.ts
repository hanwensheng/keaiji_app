import * as FileSystem from 'expo-file-system/legacy';

import { case3dElapsedMs, case3dTrace, debugLog } from '@/api';
import { IS_WEB } from '@/utils/file-system';

/** 模型缓存子目录名；与 3D 运行时宿主目录（case3d-runtime/）在 app-cache 下平级。 */
const MODEL_CACHE_DIR = 'model-assets';
/**
 * 每类资源的下载并发上限。
 *
 * 单位：个（同时进行的下载任务数）。取值必须 ≥1。
 * 模型（GLB，数十 MB）与图片（卡片图，数百 KB）各自独立队列，互不排队：
 * 首屏进入效果页/设计预览时，GLB 不再被卡片图阻塞，卡片图也不必等 GLB 结束。
 * 改动约束：调高会同步抬高瞬时带宽与内存峰值（每路下载自身还有解码/落盘缓冲），
 * 必须与纹理解码内存治理一起在目标低端机验证；不要超过 3。
 */
const MAX_CONCURRENT_DOWNLOADS_BY_KIND: Record<ModelCacheResourceKind, number> = {
  model: 2,
  image: 2,
};
/** 模型缓存目录总量上限，单位字节；超过后按最后修改时间从旧到新删除。 */
const MAX_MODEL_CACHE_BYTES = 700 * 1024 * 1024;
/** 裁剪目标，单位字节；裁剪到该值即停止，避免每次微删一点点导致频繁遍历目录。 */
const MODEL_CACHE_TRIM_TARGET_BYTES = 560 * 1024 * 1024;
/**
 * normal 队列首个任务的启动延迟，单位毫秒。
 *
 * 作用范围：仅延迟该类型队列里**第一个** normal 任务的启动，后续 normal 任务由并发空位自然放行，
 * 不是每项都延迟。目的是让首屏 high 任务先占用带宽。
 * 改动约束：分类型队列已保证 normal 不会阻塞 high，因此该值可以明显小于单队列时代；
 * 调到 0 会让启动期预热图片与首屏 GLB 同时争带宽，弱网下反而拖慢首屏。
 */
const NORMAL_MODEL_DOWNLOAD_DELAY_MS = 1200;
/**
 * 单个资源下载超时窗口，单位毫秒。downloadAsync 底层(OkHttp/NSURLSession)在弱网下可能长时间挂起,
 * 曾导致 resolve 无限等待(上游再叠 resolve 层超时兜底)。这里通过 createDownloadResumable
 * + cancelAsync 真正取消,避免下载线程被永久占用阻塞队列中的其它模型。
 * 改动约束：调小会在慢网下误杀正常下载（回退远端 URL 由 WebView 直连），调大则拉长单次失败判定。
 */
const MODEL_DOWNLOAD_TIMEOUT_MS = 30000;
const inflightModelDownloads = new Map<string, Promise<string>>();

/**
 * 按资源类型隔离的下载队列状态。
 *
 * 模型与图片各持有一条队列，因此两类资源不会互相排队（这是 S1 的主要收益）。
 * 每个队列内部：active 为当前进行中的任务数，pending 为等待放行的任务，
 * normalTimer 只用于延迟该队列首个 normal 任务的启动。
 */
type ModelDownloadQueueState = {
  active: number;
  pending: (() => void)[];
  normalTimer: ReturnType<typeof setTimeout> | null;
};

function createDownloadQueueState(): ModelDownloadQueueState {
  return { active: 0, pending: [], normalTimer: null };
}

const downloadQueues: Record<ModelCacheResourceKind, ModelDownloadQueueState> = {
  model: createDownloadQueueState(),
  image: createDownloadQueueState(),
};

/**
 * 去掉签名查询串与片段，只保留路径用于日志。
 *
 * 追踪日志必须能在团队内直接粘贴，因此绝不输出带签名参数的完整 URL。
 */
function toTraceUri(uri: string) {
  return String(uri || '').split('#')[0].split('?')[0];
}

type ModelCacheStrategy = 'fast' | 'cache-first' | 'smart';
type ModelCacheResourceKind = 'model' | 'image';

type ResolveCachedModelUriOptions = {
  strategy?: ModelCacheStrategy;
  priority?: 'high' | 'normal';
  resourceKind?: ModelCacheResourceKind;
};

/**
 * app-cache 根目录。
 *
 * WebView 的 allowingReadAccessToURL 必须同时覆盖模型缓存与 3D 运行时宿主目录，
 * 因此读权限根取这一层，而不是模型缓存子目录。
 */
export function getAppCacheRootUri() {
  if (IS_WEB || !FileSystem.documentDirectory) {
    return '';
  }

  return `${FileSystem.documentDirectory}app-cache/`;
}

function getModelCacheDirectoryUri() {
  const root = getAppCacheRootUri();

  return root ? `${root}${MODEL_CACHE_DIR}/` : '';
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
      case3dTrace('model-cache', '下载超时或失败', {
        resourceKind,
        uri: toTraceUri(uri),
        timeoutMs: MODEL_DOWNLOAD_TIMEOUT_MS,
        durationMs: case3dElapsedMs(startedAt),
      }, 'warn');
      return uri;
    }
    await deleteFileIfExists(targetUri);
    await FileSystem.moveAsync({
      from: tempUri,
      to: targetUri,
    });
    void trimModelCacheIfNeeded();

    case3dTrace('model-cache', '下载完成', {
      resourceKind,
      uri: toTraceUri(uri),
      durationMs: case3dElapsedMs(startedAt),
    });
    debugLog('model-cache', 'downloaded', { uri, cachedUri: targetUri, resourceKind, durationMs: Date.now() - startedAt });

    return targetUri;
  } catch {
    await deleteFileIfExists(tempUri);
    case3dTrace('model-cache', '下载失败回退远端', {
      resourceKind,
      uri: toTraceUri(uri),
      durationMs: case3dElapsedMs(startedAt),
    }, 'warn');
    // debugLog('model-cache', 'download failed', { uri, durationMs: Date.now() - startedAt }, 'warn');

    return uri;
  }
}

/** 取消该队列尚未触发的 normal 启动延迟；high 入队时调用，保证抢占不被延迟拖住。 */
function clearNormalDownloadTimer(queue: ModelDownloadQueueState) {
  if (!queue.normalTimer) return;
  clearTimeout(queue.normalTimer);
  queue.normalTimer = null;
}

/**
 * 尽可能放行该队列的等待任务，直到填满并发上限。
 * 用 while 而不是只放行一个，避免提高并发上限后队列仍按每次一个的节奏推进。
 */
function runNextModelDownload(resourceKind: ModelCacheResourceKind = 'model') {
  const queue = downloadQueues[resourceKind];
  const maxConcurrent = MAX_CONCURRENT_DOWNLOADS_BY_KIND[resourceKind];
  clearNormalDownloadTimer(queue);

  while (queue.active < maxConcurrent) {
    const nextTask = queue.pending.shift();

    if (!nextTask) {
      return;
    }

    queue.active += 1;
    nextTask();
  }
}

/** 延迟该队列首个 normal 任务的启动；已排期时不重复设置。 */
function scheduleNormalModelDownload(resourceKind: ModelCacheResourceKind = 'model') {
  const queue = downloadQueues[resourceKind];

  if (queue.normalTimer) {
    return;
  }

  queue.normalTimer = setTimeout(() => {
    queue.normalTimer = null;
    runNextModelDownload(resourceKind);
  }, NORMAL_MODEL_DOWNLOAD_DELAY_MS);
}

function getInflightModelDownloadKey(uri: string, resourceKind: ModelCacheResourceKind = 'model') {
  return `${resourceKind}:${uri}`;
}

function enqueueModelDownload(uri: string, priority: 'high' | 'normal', resourceKind: ModelCacheResourceKind = 'model') {
  return new Promise<string>((resolve, reject) => {
    const queue = downloadQueues[resourceKind];
    const enqueuedAt = Date.now();
    case3dTrace('model-cache', '入队', {
      resourceKind,
      priority,
      uri: toTraceUri(uri),
      waiting: queue.pending.length,
      active: queue.active,
    });
    const runTask = () => {
      case3dTrace('model-cache', '开始下载', {
        resourceKind,
        priority,
        uri: toTraceUri(uri),
        waitMs: case3dElapsedMs(enqueuedAt),
        active: queue.active,
      });
      downloadModelToCache(uri, resourceKind)
        .then(resolve, reject)
        .finally(() => {
          queue.active = Math.max(0, queue.active - 1);
          runNextModelDownload(resourceKind);
        });
    };

    if (priority === 'high') {
      queue.pending.unshift(runTask);
      runNextModelDownload(resourceKind);
    } else {
      queue.pending.push(runTask);
      scheduleNormalModelDownload(resourceKind);
    }
  });
}

/**
 * 3D 纹理会话目录与 WebView 读权限根。
 *
 * 会话纹理写在模型缓存目录内（两者都在 app-cache 下、同受读权限覆盖），
 * 目录名以 case-3d- 开头，不会被模型缓存裁剪命中。
 */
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

  /**
   * 未命中缓存时的处理：fast 只触发后台下载并立即返回远端 URL，其余策略等待下载结果。
   * 命中查询失败与未命中共用同一出口，因此只保留这一份实现（原 catch 分支与其完全重复）。
   */
  const resolveMiss = () => {
    const download = resolveCachedModelFileUri(normalizedUri, priority, resourceKind).catch(
      () => normalizedUri
    );

    return strategy === 'fast' ? normalizedUri : download;
  };

  return getExistingCachedModelUri(normalizedUri, resourceKind)
    .then((cachedUri) => cachedUri || resolveMiss())
    .catch(() => resolveMiss());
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
  for (const queue of Object.values(downloadQueues)) {
    queue.pending.splice(0, queue.pending.length);
    queue.active = 0;
    clearNormalDownloadTimer(queue);
  }

  const cacheDirectoryUri = getModelCacheDirectoryUri();

  if (!cacheDirectoryUri) {
    return;
  }

  await FileSystem.deleteAsync(cacheDirectoryUri, { idempotent: true });
}
