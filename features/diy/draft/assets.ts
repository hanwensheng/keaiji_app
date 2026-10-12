/**
 * 素材流程：复制图片文件、创建素材/图层、删除文件及画布引用。
 * 文件复制成功后才将素材写入草稿；普通图片导入不访问抠图接口。
 */
import type { DiyDraftAsset, DiyDraftAssetKind, DiySceneKey, DiyDraft } from '../document/types';
import type { ImagePickerAsset } from 'expo-image-picker';
import { IS_WEB, readFileBytes, deleteFileIfExists } from '@/utils/file-system';
import { File } from 'expo-file-system';
import {
  createDiyId,
  createNowIsoString,
  canAddDiyElement,
  createImageLikeElement,
} from '../document/queries';
import { DIY_MAX_TOTAL_ELEMENTS } from '../document/constants';
import { resolveAssetExtension, ensureDraftDirectories } from './files';
import { loadDiyDraft, saveDiyDraft } from './storage';
import { uploadCutoutAssetToRemote, deleteRemoteCutoutAsset } from './cutout-service';
import { clearDraftRenderedImages } from './rendered-images';

/**
 * 写入本地草稿时需要的图片元数据。
 */
export type LocalDraftAssetInput = {
  /** 原始文件 URI。 */
  uri: string;
  /** 导入图片宽度。 */
  width: number;
  /** 导入图片高度。 */
  height: number;
  /** 原始文件名。 */
  fileName?: string;
  /** MIME 类型。 */
  mimeType?: string | null;
  /** 资产来源。 */
  source?: DiyDraftAsset['source'];
  /** 资产类型。 */
  kind?: DiyDraftAssetKind;
  /** 若为衍生图，记录来源资产。 */
  derivedFromAssetId?: string;
};

/**
 * 将系统相册选择的图片复制到草稿沙盒目录。
 */
export async function copyPickerAssetToDraft(draftId: string, asset: ImagePickerAsset) {
  return copyLocalImageToDraft(draftId, {
    uri: asset.uri,
    fileName: asset.fileName ?? undefined,
    mimeType: asset.mimeType,
    width: asset.width ?? 0,
    height: asset.height ?? 0,
    source: 'picker',
    kind: 'editor-image',
  });
}

/**
 * 将任意本地图片复制到草稿沙盒目录。
 * 该方法统一承接系统相册和相机原图，确保两端都使用 App 持久目录 URI。
 */
export async function copyLocalImageToDraft(draftId: string, asset: LocalDraftAssetInput) {
  const extension = resolveAssetExtension(asset);
  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${extension}`;
  let targetUri = asset.uri;

  if (!IS_WEB) {
    const { assetsDirectory } = ensureDraftDirectories(draftId);

    if (!assetsDirectory) {
      throw new Error('Draft assets directory is unavailable');
    }

    const targetFile = new File(assetsDirectory, fileName);

    if (targetFile.exists) {
      targetFile.delete();
    }

    if (asset.uri.startsWith('content://')) {
      // Android 的系统相册返回 content://，不能交给 expo-file-system
      // 的 File.copy：部分设备不会抛错，但目标文件会是空文件。
      // 统一读取字节后写入草稿目录，保证编辑、截图和重启都使用同一份文件。
      targetFile.write(await readFileBytes(asset.uri));
    } else {
      try {
        new File(asset.uri).copy(targetFile);
      } catch {
        const response = await fetch(asset.uri);

        if (!response.ok) {
          throw new Error(`Unable to persist selected image: ${response.status}`);
        }

        targetFile.write(new Uint8Array(await response.arrayBuffer()));
      }
    }
    targetUri = targetFile.uri;
  }

  const savedAsset: DiyDraftAsset = {
    id: createDiyId('asset'),
    fileName,
    uri: targetUri,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    source: asset.source ?? 'generated',
    kind: asset.kind ?? 'editor-image',
    derivedFromAssetId: asset.derivedFromAssetId,
    createdAt: createNowIsoString(),
  };

  return savedAsset;
}

/**
 * 将图片资产直接插入指定草稿和场景。
 * 该方法把持久化后的图片直接写入 DIY 编辑器草稿。
 */
export async function addImageAssetToDraft(params: {
  /** 草稿 ID。 */
  draftId: string;
  /** 新图片信息。 */
  asset: LocalDraftAssetInput;
  /** 插入到哪个场景。 */
  scene: DiySceneKey;
  /** 业务展示名。 */
  name?: string;
  /** 元素类型。 */
  type?: 'image' | 'cutout';
  /** 素材类型。 */
  kind?: DiyDraftAssetKind;
  /** 来源素材。 */
  derivedFromAssetId?: string;
}) {
  const draft = await loadDiyDraft(params.draftId);

  if (!draft) {
    return null;
  }

  // 持久化前再次检查图层上限；页面入口校验不能代替此处的领域校验。
  if (!canAddDiyElement(draft, DIY_MAX_TOTAL_ELEMENTS)) {
    return null;
  }

  const nextAssetKind = params.kind ?? params.asset.kind;
  const localSavedAsset = await copyLocalImageToDraft(params.draftId, {
    ...params.asset,
    kind: nextAssetKind,
    derivedFromAssetId: params.derivedFromAssetId ?? params.asset.derivedFromAssetId,
  });
  const savedAsset =
    nextAssetKind === 'cutout-result'
      ? await uploadCutoutAssetToRemote(localSavedAsset)
      : localSavedAsset;
  const nextElement = createImageLikeElement({
    type: params.type ?? 'image',
    scene: params.scene,
    name: params.name || params.asset.fileName || '图片',
    assetId: savedAsset.id,
    width: savedAsset.width,
    height: savedAsset.height,
  });

  prependDraftAsset(draft, savedAsset);
  draft.scenes[params.scene].elements.push(nextElement);
  draft.activeScene = params.scene;
  clearDraftRenderedImages(draft);
  draft.pendingCutoutAssetId = undefined;
  draft.pendingCutoutSceneKey = undefined;
  draft.status = 'editing';
  draft.updatedAt = createNowIsoString();

  const savedDraft = await saveDiyDraft(draft);

  return {
    draft: savedDraft,
    asset: savedAsset,
    elementId: nextElement.id,
  };
}

/**
 * 删除草稿中的指定素材，并同步清理引用该素材的画布元素。
 * 抠图库里的删除动作会走这条链路，避免留下悬空 assetId。
 */
export async function removeDraftAsset(params: {
  /** 草稿 ID。 */
  draftId: string;
  /** 要删除的素材 ID。 */
  assetId: string;
}) {
  const draft = await loadDiyDraft(params.draftId);

  if (!draft) {
    return null;
  }

  const targetAsset = draft.assets.find((item) => item.id === params.assetId);

  if (!targetAsset) {
    return draft;
  }

  removeDraftAssetReference(draft, params.assetId);

  clearDraftRenderedImages(draft);
  draft.status = 'editing';
  draft.updatedAt = createNowIsoString();

  if (!IS_WEB && targetAsset.uri) {
    try {
      deleteFileIfExists(targetAsset.uri);
    } catch (error) {
      console.warn('DIY 删除本地草稿素材文件失败', error);
    }
  }

  if (targetAsset.kind === 'cutout-result') {
    await deleteRemoteCutoutAsset(targetAsset.remoteId);
  }

  return saveDiyDraft(draft);
}


/** 按 ID 去重后将素材放到图库首位；仅更新内存，文件和保存由调用流程负责。 */
export function prependDraftAsset(draft: DiyDraft, asset: DiyDraftAsset) {
  draft.assets = [asset, ...draft.assets.filter((item) => item.id !== asset.id)];
  return draft;
}

/** 同时移除双场景引用及待确认状态，防止删除素材后留下悬空 assetId。 */
export function removeDraftAssetReference(draft: DiyDraft, assetId: string) {
  draft.assets = draft.assets.filter((item) => item.id !== assetId);
  draft.scenes.background.elements = draft.scenes.background.elements.filter((item) => item.type === 'text' || item.type === 'sticker' || item.assetId !== assetId);
  draft.scenes.foreground.elements = draft.scenes.foreground.elements.filter((item) => item.type === 'text' || item.type === 'sticker' || item.assetId !== assetId);
  if (draft.pendingCutoutAssetId === assetId) {
    draft.pendingCutoutAssetId = undefined;
    draft.pendingCutoutSceneKey = undefined;
  }
  return draft;
}
