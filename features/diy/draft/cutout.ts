/**
 * 抠图业务流程：请求预览、确认后原位替换、待确认素材与图库同步。
 * 上传与确认分离，确认时重新校验原图层/素材，避免覆盖已变化的对象。
 */
import type { DiyDraftAsset, DiySceneKey, DiyDraft } from '../document/types';
import { Image } from 'react-native';
import {
  createNowIsoString,
  canAddDiyElement,
  createImageLikeElement,
  createDiyId,
  buildDraftSummary,
} from '../document/queries';
import { DIY_MAX_TOTAL_ELEMENTS } from '../document/constants';
import { getAccessToken } from '@/api';
import { copyLocalImageToDraft, prependDraftAsset, removeDraftAsset, discardUnreferencedDraftAssets, saveDraftWithNewAsset } from './assets';
import type { LocalDraftAssetInput } from './assets';
import { loadDiyDraft, saveDiyDraft } from './storage';
import { uploadCutoutAssetToRemote, listRemoteCutoutItems, getAssetFileNameFromUri } from './cutout-service';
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

  draft.assets.unshift(cutoutAsset);
  draft.scenes[sceneKey].elements = draft.scenes[sceneKey].elements.map((element) => {
    if (element.id !== sourceElement.id || element.type !== 'image') {
      return element;
    }

    return {
      ...element,
      type: 'cutout' as const,
      assetId: cutoutAsset.id,
      updatedAt: now,
    };
  });
  clearDraftRenderedImages(draft);
  draft.status = 'editing';
  draft.updatedAt = now;

  const savedDraft = await saveDraftWithNewAsset(draft, cutoutAsset);
  if (!savedDraft) return null;

  return {
    draft: savedDraft,
    asset: cutoutAsset,
    elementId: sourceElement.id,
  };
}

/**
 * 仅保存 AI 抠图结果到草稿图库，并挂起为“待确认添加”的状态。
 * 该资产会先回到编辑器里展示确认弹层，用户确认后才真正插入发起抠图的场景。
 */
export async function storePendingCutoutAsset(params: {
  /** 草稿 ID。 */
  draftId: string;
  /** 确认添加时要插入的场景。 */
  scene: DiySceneKey;
  /** 抠图后的图片信息。 */
  asset: LocalDraftAssetInput;
  /** 来源素材资产 ID。 */
  derivedFromAssetId?: string;
  /** 展示名称。 */
  name?: string;
}) {
  const draft = await loadDiyDraft(params.draftId);

  if (!draft) {
    return null;
  }

  const localSavedAsset = await copyLocalImageToDraft(params.draftId, {
    ...params.asset,
    kind: 'cutout-result',
    source: 'generated',
    derivedFromAssetId: params.derivedFromAssetId,
  });
  let savedAsset: DiyDraftAsset | undefined;
  try {
    const uploadedAsset = await uploadCutoutAssetToRemote(localSavedAsset);
    const remoteUri = uploadedAsset.remoteUri;

    if (!remoteUri) {
      throw new Error('抠图失败，请稍后重试。');
    }

    savedAsset = await persistRemoteCutoutAsset({
      draftId: params.draftId,
      remoteId: uploadedAsset.remoteId,
      remoteUri,
      fileName: params.name || uploadedAsset.fileName,
      width: uploadedAsset.width,
      height: uploadedAsset.height,
      derivedFromAssetId: params.derivedFromAssetId,
    });

    prependDraftAsset(draft, savedAsset);
    markPendingCutout(draft, savedAsset.id, params.scene);
    clearDraftRenderedImages(draft);
    draft.status = 'editing';
    draft.updatedAt = createNowIsoString();

    const savedDraft = await saveDraftWithNewAsset(draft, savedAsset);
    if (!savedDraft) return null;

    return {
      draft: savedDraft,
      asset: savedAsset,
    };
  } finally {
    // 上传源从不写入 JSON；结果只有确认未被引用时才回收，保留索引失败后的有效素材。
    await discardUnreferencedDraftAssets(params.draftId, [localSavedAsset, ...(savedAsset ? [savedAsset] : [])]);
  }
}

/**
 * 清除待确认的抠图结果挂起状态，并删除这次未确认的抠图资产。
 */
export async function clearPendingCutoutAsset(draftId: string) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  if (!draft.pendingCutoutAssetId) {
    return draft;
  }

  return removeDraftAsset({
    draftId,
    assetId: draft.pendingCutoutAssetId,
  });
}

/**
 * 将图库中的抠图结果插入到当前编辑场景。
 */
export async function addCutoutAssetToDraft(params: {
  /** 草稿 ID。 */
  draftId: string;
  /** 要插入的抠图资产 ID。 */
  assetId: string;
  /** 可选展示名称。 */
  name?: string;
}) {
  const draft = await loadDiyDraft(params.draftId);

  if (!draft) {
    return null;
  }

  if (!canAddDiyElement(draft, DIY_MAX_TOTAL_ELEMENTS)) {
    return null;
  }

  const targetAsset = draft.assets.find((item) => item.id === params.assetId);

  if (!targetAsset) {
    return null;
  }

  const targetSceneKey = resolvePendingCutoutScene(draft);
  const nextElement = createImageLikeElement({
    type: 'cutout',
    scene: targetSceneKey,
    name: params.name || targetAsset.fileName || '抠图',
    assetId: targetAsset.id,
    width: targetAsset.width,
    height: targetAsset.height,
  });

  draft.scenes[targetSceneKey].elements.push(nextElement);
  draft.activeScene = targetSceneKey;
  draft.pendingCutoutAssetId = undefined;
  draft.pendingCutoutSceneKey = undefined;
  clearDraftRenderedImages(draft);
  draft.status = 'editing';
  draft.updatedAt = createNowIsoString();

  const savedDraft = await saveDiyDraft(draft);

  return {
    draft: savedDraft,
    asset: targetAsset,
    elementId: nextElement.id,
  };
}

/**
 * 将远端抠图记录同步到当前草稿抠图库。
 * 同步失败时静默回退，不影响本地编辑链路。
 */
export async function syncRemoteCutoutLibrary(draftId: string) {
  if (!getAccessToken()) {
    return loadDiyDraft(draftId);
  }

  try {
    const remoteItems = await listRemoteCutoutItems();
    const draft = await loadDiyDraft(draftId);

    if (!draft || remoteItems.length === 0) {
      return draft;
    }

    const existingByRemoteId = new Set(
      draft.assets
        .filter((item) => item.kind === 'cutout-result' && item.remoteId)
        .map((item) => item.remoteId as string)
    );
    const existingByUri = new Set(
      draft.assets
        .filter((item) => item.kind === 'cutout-result' && item.remoteUri)
        .map((item) => item.remoteUri as string)
    );
    const appendedAssets: DiyDraftAsset[] = [];

    for (const item of remoteItems) {
      if ((item.remoteId && existingByRemoteId.has(item.remoteId)) || (item.remoteUri && existingByUri.has(item.remoteUri))) {
        continue;
      }

      appendedAssets.push({
        id: createDiyId('asset'),
        fileName: item.fileName || getAssetFileNameFromUri(item.remoteUri || ''),
        uri: item.remoteUri || '',
        remoteId: item.remoteId,
        remoteUri: item.remoteUri,
        mimeType: 'image/png',
        width: item.width ?? 720,
        height: item.height ?? 720,
        source: 'generated',
        kind: 'cutout-result',
        createdAt: createNowIsoString(),
      });
    }

    if (appendedAssets.length === 0) {
      return draft;
    }

    draft.assets = [...appendedAssets, ...draft.assets];
    draft.updatedAt = createNowIsoString();
    draft.summary = buildDraftSummary(draft);

    return draft;
  } catch {
    return loadDiyDraft(draftId);
  }
}


/** 记录发起抠图的场景并激活它；用户确认之前只挂起素材，不插入图层。 */
export function markPendingCutout(draft: DiyDraft, assetId: string, scene: DiySceneKey) {
  draft.pendingCutoutAssetId = assetId;
  draft.pendingCutoutSceneKey = scene;
  draft.activeScene = scene;
  return draft;
}

/** 仅清理内存中的待确认标记；需要删除文件时使用 clearPendingCutoutAsset。 */
export function clearPendingCutout(draft: DiyDraft) {
  draft.pendingCutoutAssetId = undefined;
  draft.pendingCutoutSceneKey = undefined;
  return draft;
}

/** 确认添加时优先回到发起场景；普通图库插入才使用当前场景。 */
export function resolvePendingCutoutScene(draft: DiyDraft): DiySceneKey {
  return draft.pendingCutoutSceneKey ?? draft.activeScene;
}
