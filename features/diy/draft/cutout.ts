/**
 * 抠图业务流程：请求预览、确认后原位替换。
 * 上传与确认分离，确认时重新校验原图层/素材，避免覆盖已变化的对象。
 */
import type { DiyDraftAsset } from '../document/types';
import { Image } from 'react-native';
import {
  createNowIsoString,
} from '../document/queries';
import { copyLocalImageToDraft, prependDraftAsset, saveDraftWithNewAsset } from './assets';
import { loadDiyDraft } from './storage';
import { uploadCutoutAssetToRemote } from './cutout-service';
import { clearDraftRenderedImages } from './rendered-images';

/** 将远端透明图复制成草稿私有素材，保留来源 ID；此步骤不插入图层或保存草稿。 */
async function persistRemoteCutoutAsset(params: {
  draftId: string;
  remoteId?: string;
  remoteUri: string;
  fileName?: string;
  width: number;
  height: number;
  derivedFromAssetId?: string;
}) {
  const localCutoutAsset = await copyLocalImageToDraft(params.draftId, {
    uri: params.remoteUri,
    fileName: params.fileName,
    mimeType: 'image/png',
    width: params.width,
    height: params.height,
    source: 'generated',
    kind: 'cutout-result',
    derivedFromAssetId: params.derivedFromAssetId,
  });

  return {
    ...localCutoutAsset,
    remoteId: params.remoteId,
    remoteUri: params.remoteUri,
  } satisfies DiyDraftAsset;
}

/** 已上传且可预览、但尚未写入草稿的抠图结果。 */
export type PreparedSelectedImageCutout = {
  elementId: string;
  sourceAssetId: string;
  remoteId?: string;
  remoteUri: string;
  fileName: string;
  width: number;
  height: number;
};

/** 上传选中图片并验证抠图结果；不修改草稿或画布。 */
export async function requestSelectedImageCutout(params: {
  draftId: string;
  elementId: string;
}) {
  const draft = await loadDiyDraft(params.draftId);

  if (!draft) {
    return null;
  }

  const sceneKey = (['background', 'foreground'] as const).find((key) => {
    return draft.scenes[key].elements.some((item) => item.id === params.elementId);
  });
  const sourceElement = sceneKey
    ? draft.scenes[sceneKey].elements.find((item) => item.id === params.elementId)
    : undefined;

  if (!sceneKey || !sourceElement || sourceElement.type !== 'image') {
    return null;
  }

  const sourceAsset = draft.assets.find((item) => item.id === sourceElement.assetId);

  if (!sourceAsset?.uri) {
    return null;
  }

  const uploadedAsset = await uploadCutoutAssetToRemote(sourceAsset);
  const remoteUri = uploadedAsset.remoteUri;

  if (!remoteUri) {
    throw new Error('抠图失败，请稍后重试。');
  }

  if (!(await Image.prefetch(remoteUri))) {
    throw new Error('抠图结果加载失败，请稍后重试。');
  }

  return {
    elementId: sourceElement.id,
    sourceAssetId: sourceAsset.id,
    remoteId: uploadedAsset.remoteId,
    remoteUri,
    fileName: uploadedAsset.fileName,
    width: uploadedAsset.width,
    height: uploadedAsset.height,
  } satisfies PreparedSelectedImageCutout;
}

/**
 * 用户确认后，将已预览的透明抠图原位替换到当前图层。
 */
export async function replaceImageWithCutoutResult(params: {
  draftId: string;
  preparedCutout: PreparedSelectedImageCutout;
  isCancelled?: () => boolean;
}) {
  const draft = await loadDiyDraft(params.draftId);

  if (!draft) {
    return null;
  }

  const sceneKey = (['background', 'foreground'] as const).find((key) => {
    return draft.scenes[key].elements.some(
      (item) => item.id === params.preparedCutout.elementId
    );
  });
  const sourceElement = sceneKey
    ? draft.scenes[sceneKey].elements.find(
        (item) => item.id === params.preparedCutout.elementId
      )
    : undefined;

  if (
    !sceneKey ||
    !sourceElement ||
    sourceElement.type !== 'image' ||
    sourceElement.assetId !== params.preparedCutout.sourceAssetId
  ) {
    return null;
  }

  const sourceAsset = draft.assets.find((item) => item.id === sourceElement.assetId);

  if (!sourceAsset) {
    return null;
  }

  const persistedCutoutAsset = await persistRemoteCutoutAsset({
    draftId: params.draftId,
    remoteId: params.preparedCutout.remoteId,
    remoteUri: params.preparedCutout.remoteUri,
    fileName: params.preparedCutout.fileName,
    width: params.preparedCutout.width,
    height: params.preparedCutout.height,
    derivedFromAssetId: sourceAsset.id,
  });
  const now = createNowIsoString();
  const cutoutAsset: DiyDraftAsset = {
    ...persistedCutoutAsset,
    createdAt: now,
  };

  const savedDraft = await saveDraftWithNewAsset(draft, cutoutAsset, latest => {
    const currentScene = (['background', 'foreground'] as const).find(key =>
      latest.scenes[key].elements.some(element => element.id === sourceElement.id));
    const currentElement = currentScene && latest.scenes[currentScene].elements.find(element => element.id === sourceElement.id);
    // 下载期间目标可能被删除或换图；保留最新位置/样式，只替换仍匹配的来源。
    if (!currentScene || !currentElement || currentElement.type !== 'image' ||
      currentElement.assetId !== params.preparedCutout.sourceAssetId) return null;
    prependDraftAsset(latest, cutoutAsset);
    latest.scenes[currentScene].elements = latest.scenes[currentScene].elements.map(element =>
      element.id === currentElement.id ? { ...currentElement, type: 'cutout' as const, assetId: cutoutAsset.id, updatedAt: now } : element);
    clearDraftRenderedImages(latest);
    latest.status = 'editing';
    latest.updatedAt = now;
    return latest;
  }, params.isCancelled);
  if (!savedDraft) return null;

  return {
    draft: savedDraft,
    asset: cutoutAsset,
    elementId: sourceElement.id,
  };
}
