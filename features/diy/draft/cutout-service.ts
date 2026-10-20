import { getDiyDraftSessionVersion } from './storage';
/**
 * 抠图服务边界：解析远端字段、限制上传尺寸与体积、上传及远端删除。
 * 不读写草稿；网络结果由 cutout 流程在用户确认后提交。
 */
import { readRemoteString, readRemoteNumber, extractRemoteArray } from '@/utils/remote-data';
import { readFileBytes, createMultipartFilePart, deleteFileIfExists } from '@/utils/file-system';
import type { DiyDraftAsset } from '../document/types';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { getAccessToken, unwrapApiResult } from '@/api';
import { userCutoutApi } from '@/api/modules';

type RemoteCutoutItem = {
  remoteId?: string;
  remoteUri?: string;
  fileName?: string;
  width?: number;
  height?: number;
};

/** 服务端上传上限：体积不超过 1 MiB，宽高严格小于 2000。 */
const CUTOUT_UPLOAD_MAX_FILE_BYTES = 1024 * 1024;

/** 缩放目标使用 1999，避免正好 2000 被服务端拒绝。 */
const CUTOUT_UPLOAD_MAX_DIMENSION = 1999;

/** 每轮从高质量向低质量尝试，达标立即返回，沿用现有处理顺序。 */
const CUTOUT_UPLOAD_COMPRESS_STEPS = [0.86, 0.74, 0.62, 0.5, 0.38, 0.28];

/** 首轮按尺寸上限缩放，后续轮每次最多保留上一轮尺寸的 85%。 */
const CUTOUT_UPLOAD_RESIZE_RATIO = 0.85;

/** 单边尺寸缩放下限；六轮后仍不满足体积约束则报告失败。 */
const CUTOUT_UPLOAD_MIN_DIMENSION = 200;

const readUnknownString = readRemoteString;

const readUnknownNumber = readRemoteNumber;

/** 统一图库列表字段，忽略缺少图片地址的记录；保留远端 ID 用于去重和删除。 */
function parseRemoteCutoutItems(data: unknown): RemoteCutoutItem[] {
  const source = extractRemoteArray<Record<string, unknown>>(data);

  const mapped = source.map<RemoteCutoutItem | null>((item) => {
      const remoteUri =
        readUnknownString(item, ['cutoutImg', 'img', 'url', 'fileUrl']) || undefined;

      if (!remoteUri) {
        return null;
      }

      const remoteId = readUnknownString(item, ['pkId', 'id']) || undefined;

      return {
        remoteId,
        remoteUri,
        fileName: readUnknownString(item, ['fileName', 'name']) || undefined,
        width: readUnknownNumber(item, ['width', 'imgWidth']),
        height: readUnknownNumber(item, ['height', 'imgHeight']),
      } satisfies RemoteCutoutItem;
    });

  return mapped.filter((item): item is RemoteCutoutItem => Boolean(item));
}

/** 获取远端图库记录；仅处理接口/字段，草稿去重与写回由 cutout 负责。 */
export async function listRemoteCutoutItems() {
  const result = await userCutoutApi.findAllBySearch(
    { pageNum: 1, pageSize: 200 },
    { skipAuthRefresh: true }
  );
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载抠图库失败。',
  });
  return parseRemoteCutoutItems(payload);
}

/** 统一上传接口返回的单条记录；缺少图片地址表示没有可用的抠图结果。 */
function extractRemoteCutoutItem(data: unknown): RemoteCutoutItem | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const source = data as Record<string, unknown>;
  const remoteUri =
    readUnknownString(source, ['cutoutImg', 'img', 'url', 'fileUrl']) || undefined;

  if (!remoteUri) {
    return null;
  }

  return {
    remoteId: readUnknownString(source, ['pkId', 'id']) || undefined,
    remoteUri,
    fileName: readUnknownString(source, ['fileName', 'name']) || undefined,
    width: readUnknownNumber(source, ['width', 'imgWidth']),
    height: readUnknownNumber(source, ['height', 'imgHeight']),
  };
}

/** 仅接受数字 ID；超出安全整数范围时保留字符串，避免精度丢失误删记录。 */
function toRemoteDeleteId(remoteId?: string) {
  if (!remoteId || !/^\d+$/.test(remoteId)) {
    return undefined;
  }

  const numeric = Number(remoteId);
  return Number.isSafeInteger(numeric) ? numeric : remoteId;
}

/** 剥离查询参数和片段后取文件名；地址无文件名时生成 PNG 名称。 */
export function getAssetFileNameFromUri(uri: string) {
  const normalized = uri.split('?')[0]?.split('#')[0] ?? uri;
  const tokens = normalized.split('/').filter(Boolean);
  const tail = tokens[tokens.length - 1];

  if (!tail) {
    return `cutout_${Date.now()}.png`;
  }

  return tail;
}

/** 压缩结果使用 JPEG，统一更换扩展名，避免服务端按旧后缀误判格式。 */
function buildCutoutUploadFileName(fileName?: string) {
  const sourceName = fileName?.trim() || `cutout_${Date.now()}.jpg`;
  const strippedName = sourceName.replace(/\.[a-zA-Z0-9]+$/, '');
  return `${strippedName}.jpg`;
}

/** 按实际字节长度检查上传体积，不依赖选图元数据中的估算值。 */
async function getLocalFileSize(uri: string) {
  return (await readFileBytes(uri)).length;
}

/** 同时检查体积和双边尺寸；服务端要求宽高严格小于 2000。 */
function isCutoutAssetWithinUploadLimit(params: {
  width: number;
  height: number;
  fileSize: number;
}) {
  return (
    params.fileSize <= CUTOUT_UPLOAD_MAX_FILE_BYTES &&
    params.width < 2000 &&
    params.height < 2000
  );
}

/** 合规原图直接上传；否则分轮缩小和压缩，达到限制立即返回，耗尽轮次则抛错。 */
async function prepareCutoutAssetForUpload(asset: DiyDraftAsset, temporaryUris: Set<string>) {
  let workingUri = asset.uri;
  let workingWidth = Math.max(1, asset.width || 1);
  let workingHeight = Math.max(1, asset.height || 1);
  let fileSize = await getLocalFileSize(workingUri);

  if (isCutoutAssetWithinUploadLimit({ width: workingWidth, height: workingHeight, fileSize })) {
    return {
      uri: workingUri,
      width: workingWidth,
      height: workingHeight,
      mimeType: asset.mimeType || 'image/png',
      fileName: asset.fileName || buildCutoutUploadFileName(asset.fileName),
    };
  }

  for (let round = 0; round < 6; round += 1) {
    const maxDimension = Math.max(workingWidth, workingHeight);
    const limitScale =
      maxDimension > CUTOUT_UPLOAD_MAX_DIMENSION
        ? CUTOUT_UPLOAD_MAX_DIMENSION / maxDimension
        : 1;
    const resizeScale = round === 0 ? limitScale : Math.min(limitScale, CUTOUT_UPLOAD_RESIZE_RATIO);
    const nextWidth = Math.max(
      CUTOUT_UPLOAD_MIN_DIMENSION,
      Math.floor(workingWidth * resizeScale)
    );
    const nextHeight = Math.max(
      CUTOUT_UPLOAD_MIN_DIMENSION,
      Math.floor(workingHeight * resizeScale)
    );
    const shouldResize = nextWidth < workingWidth || nextHeight < workingHeight;
    const actions = shouldResize
      ? [
          {
            resize: {
              width: nextWidth,
              height: nextHeight,
            },
          },
        ]
      : [];

    for (const compress of CUTOUT_UPLOAD_COMPRESS_STEPS) {
      const result = await manipulateAsync(workingUri, actions, {
        compress,
        format: SaveFormat.JPEG,
      });
      if (result.uri !== asset.uri) temporaryUris.add(result.uri);
      fileSize = await getLocalFileSize(result.uri);

      if (
        isCutoutAssetWithinUploadLimit({
          width: result.width,
          height: result.height,
          fileSize,
        })
      ) {
        return {
          uri: result.uri,
          width: result.width,
          height: result.height,
          mimeType: 'image/jpeg',
          fileName: buildCutoutUploadFileName(asset.fileName),
        };
      }

      workingUri = result.uri;
      workingWidth = result.width;
      workingHeight = result.height;
    }
  }

  throw new Error('抠图素材处理失败，请稍后重试。');
}

/** 先校验登录，再准备 multipart 上传；返回远端标识但不改变草稿或替换本地图。 */
export async function uploadCutoutAssetToRemote(asset: DiyDraftAsset) {
  const token = getAccessToken();
  const generation = getDiyDraftSessionVersion();
  if (!token) {
    throw new Error('请先登录后再使用抠图。');
  }

  const temporaryUris = new Set<string>();
  try {
    // 抠图服务对上传体积和分辨率敏感，先在本地压到约束范围内。
    const uploadAsset = await prepareCutoutAssetForUpload(asset, temporaryUris);
    const formData = new FormData();
    formData.append(
      'file',
      await createMultipartFilePart({
        uri: uploadAsset.uri,
        fileName: uploadAsset.fileName,
        mimeType: uploadAsset.mimeType,
      })
    );

    if (generation !== getDiyDraftSessionVersion() || token !== getAccessToken()) throw new Error('账号已切换，已取消抠图上传');
    const result = await userCutoutApi.saveByFile(formData, {
      skipAuth: true, headers: { Authorization: token },
      // 非 10000 的业务错误需要留在精调页的抠图失败态展示服务端 msg。
      allowBusinessError: true,
      skipAuthRefresh: true,
    });
    if (generation !== getDiyDraftSessionVersion() || token !== getAccessToken()) throw new Error('账号已切换，已取消抠图上传');
    const payload = unwrapApiResult<unknown>(result, {
      allowEmpty: true,
      fallbackMessage: '抠图上传失败。',
    });
    const remoteItem = extractRemoteCutoutItem(payload);

    if (!remoteItem?.remoteUri) {
      throw new Error('抠图失败，请稍后重试。');
    }

    return {
      ...asset,
      remoteId: remoteItem.remoteId ?? asset.remoteId,
      remoteUri: remoteItem.remoteUri ?? asset.remoteUri,
    };
  } catch (error) {
    throw error instanceof Error ? error : new Error('抠图失败，请稍后重试。');
  } finally {
    // multipart 上传结束后才释放压缩图；原图不属于本次派生任务。
    for (const uri of temporaryUris) {
      try { deleteFileIfExists(uri); }
      catch (error) { console.warn('DIY 清理抠图上传临时图失败', error); }
    }
  }
}

/** 远端删除采用尽力而为策略；无登录/非法 ID 直接跳过，失败不阻断本地删除。 */
export async function deleteRemoteCutoutAsset(remoteId?: string) {
  const pkId = toRemoteDeleteId(remoteId);

  if (!pkId || !getAccessToken()) {
    return;
  }

  try {
    await userCutoutApi.deleteById(pkId, {
      skipAuthRefresh: true,
    });
  } catch {
    // 远端删除失败不阻断本地删除流程。
  }
}
