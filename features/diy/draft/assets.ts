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
import { resolveAssetExtension, ensureDraftDirectories, getDraftAssetsDirectory } from './files';
import { loadDiyDraft, updatePersistedDiyDraft, readPersistedDraftAssets, assertCurrentDiyDraftAccess, getDiyDraftSessionVersion } from './storage';
import { uploadCutoutAssetToRemote, deleteRemoteCutoutAsset } from './cutout-service';
import { clearDraftRenderedImages } from './rendered-images';
import { persistDraftAssetPreview } from './asset-preview';
import { waitForDiyExportAssetLeases } from '../export/asset-lease';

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
  await assertCurrentDiyDraftAccess(draftId);
  const extension = resolveAssetExtension(asset);
  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${extension}`;
  let targetUri = asset.uri;

  if (!IS_WEB) {
    const { assetsDirectory } = ensureDraftDirectories(draftId);

    if (!assetsDirectory) {
      throw new Error('Draft assets directory is unavailable');
    }

    const targetFile = new File(assetsDirectory, fileName);

    try {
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
    } catch (error) {
      // copy/write 可能先创建部分文件再失败；只清理本次新建目标，不碰相册原图。
      try { deleteFileIfExists(targetFile.uri); }
      catch (cleanupError) { console.warn('DIY 清理导入失败文件失败', cleanupError); }
      throw error;
    }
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

  savedAsset.previewUri = await persistDraftAssetPreview(draftId, savedAsset);
  // 裁剪/抠图产生的临时 file:// 已复制进草稿目录；仅清理 generated 临时源，
  // picker/camera 原图必须保留，避免误删用户相册或相机文件。
  if (
    !IS_WEB &&
    asset.source === 'generated' &&
    asset.uri.startsWith('file://') &&
    asset.uri !== targetUri
  ) {
    try { deleteFileIfExists(asset.uri); }
    catch (error) { console.warn('DIY 清理裁剪临时文件失败', error); }
  }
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
  /** 编辑页面离开/换草稿后不再提交晚到结果；已经开始的原生写入不能撤销。 */
  isCancelled?: () => boolean;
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
  try {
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

    const savedDraft = await saveDraftWithNewAsset(draft, savedAsset, latest => {
      // 复制/上传期间其他导入也可能成功，最终预算必须在同草稿队首校验。
      if (!canAddDiyElement(latest, DIY_MAX_TOTAL_ELEMENTS)) return null;
      prependDraftAsset(latest, savedAsset);
      latest.scenes[params.scene].elements.push(nextElement);
      latest.activeScene = params.scene;
      clearDraftRenderedImages(latest);
      latest.status = 'editing';
      latest.updatedAt = createNowIsoString();
      return latest;
    }, params.isCancelled);
    if (!savedDraft) return null;

    return {
      draft: savedDraft,
      asset: savedAsset,
      elementId: nextElement.id,
    };
  } catch (error) {
    await discardUnreferencedDraftAssets(params.draftId, [localSavedAsset]);
    throw error;
  }
}

/** 只回收本次任务创建的草稿私有文件；JSON 已引用或引用无法读取时保留。 */
export async function discardUnreferencedDraftAssets(draftId: string, assets: DiyDraftAsset[]) {
  if (IS_WEB || assets.length === 0) return;
  try {
    const persisted = await readPersistedDraftAssets(draftId);
    const referenced = new Set(persisted.flatMap((asset) => [asset.uri, asset.previewUri]));
    const assetsUri = getDraftAssetsDirectory(draftId).uri;
    const directoryUri = assetsUri.endsWith('/') ? assetsUri : assetsUri + '/';
    for (const asset of assets) {
      if (persisted.some((item) => item.id === asset.id)) continue;
      for (const uri of new Set([asset.uri, asset.previewUri])) {
        if (!uri?.startsWith(directoryUri) || referenced.has(uri)) continue;
        await waitForDiyExportAssetLeases([uri]);
        try { deleteFileIfExists(uri); }
        catch (error) { console.warn('DIY 清理未提交素材失败', error); }
      }
    }
  } catch (error) {
    console.warn('DIY 无法确认素材引用，保留文件', error);
  }
}

/** 删除/清空会让旧保存跳过；只有素材实际写入 JSON 才能报告导入成功。 */
export async function saveDraftWithNewAsset(draft: DiyDraft, asset: DiyDraftAsset,
  mutate: (latest: DiyDraft) => DiyDraft | null, isCancelled?: () => boolean) {
  try {
    const saved = await updatePersistedDiyDraft(draft.draftId, async latest => {
      // 原生复制无法取消；账号/商品切换后的旧任务只回收自己的文件，不写入新会话。
      if (isCancelled?.() || latest.storageSession !== draft.storageSession || JSON.stringify(latest.product) !== JSON.stringify(draft.product)) return null;
      return mutate(latest);
    });
    if (saved && (await readPersistedDraftAssets(draft.draftId)).some((item) => item.id === asset.id)) {
      return saved;
    }
    await discardUnreferencedDraftAssets(draft.draftId, [asset]);
    return null;
  } catch (error) {
    await discardUnreferencedDraftAssets(draft.draftId, [asset]);
    throw error;
  }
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

  let savedDraft: DiyDraft | null;
  try {
    savedDraft = await updatePersistedDiyDraft(params.draftId, async latest => {
      removeDraftAssetReference(latest, params.assetId);
      clearDraftRenderedImages(latest);
      latest.status = 'editing';
      latest.updatedAt = createNowIsoString();
      return latest;
    });
  } finally {
    // JSON 失败保留旧引用；仅索引失败时 JSON 已移除素材，仍应清理私有文件。
    await waitForDiyExportAssetLeases([targetAsset.uri, targetAsset.previewUri]);
    await discardUnreferencedDraftAssets(params.draftId, [targetAsset]);
  }

  if (draft.storageSession !== getDiyDraftSessionVersion()) return null;
  if (targetAsset.kind === 'cutout-result') {
    await deleteRemoteCutoutAsset(targetAsset.remoteId);
  }

  return savedDraft;
}


/** 按 ID 去重后将素材放到图库首位；仅更新内存，文件和保存由调用流程负责。 */
export function prependDraftAsset(draft: DiyDraft, asset: DiyDraftAsset) {
  draft.assets = [asset, ...draft.assets.filter((item) => item.id !== asset.id)];
  return draft;
}

/** 同时移除双场景引用，防止删除素材后留下悬空 assetId。 */
export function removeDraftAssetReference(draft: DiyDraft, assetId: string) {
  draft.assets = draft.assets.filter((item) => item.id !== assetId);
  draft.scenes.background.elements = draft.scenes.background.elements.filter((item) => item.type === 'text' || item.type === 'sticker' || item.assetId !== assetId);
  draft.scenes.foreground.elements = draft.scenes.foreground.elements.filter((item) => item.type === 'text' || item.type === 'sticker' || item.assetId !== assetId);
  return draft;
}
