import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';

import {
  DIY_ACTIVE_DRAFT_STORAGE_KEY,
  DIY_DRAFT_INDEX_STORAGE_KEY,
  DIY_DRAFT_ROOT_DIR,
  DIY_DRAFT_SCHEMA_VERSION,
} from './constants';
import type {
  DiyDraft,
  DiyDraftAsset,
  DiyDraftIndexItem,
  DiyDraftProduct,
  DiySceneKey,
} from './types';
import {
  buildDraftSummary,
  cloneDraft,
  createDiyId,
  createEmptyDraft,
  createImageLikeElement,
  createNowIsoString,
  getNextZIndex,
} from './utils';

/**
 * 获取 DIY 草稿根目录。
 */
function getDraftRootDirectory() {
  return new Directory(Paths.document, DIY_DRAFT_ROOT_DIR);
}

/**
 * 获取单个草稿目录。
 */
function getDraftDirectory(draftId: string) {
  return new Directory(getDraftRootDirectory(), draftId);
}

/**
 * 获取单个草稿的 JSON 文件。
 */
function getDraftFile(draftId: string) {
  return new File(getDraftDirectory(draftId), 'draft.json');
}

/**
 * 获取单个草稿的素材目录。
 */
function getDraftAssetsDirectory(draftId: string) {
  return new Directory(getDraftDirectory(draftId), 'assets');
}

/**
 * 写入本地草稿时需要的图片元数据。
 */
type LocalDraftAssetInput = {
  /** 原始文件 URI。 */
  uri: string;
  /** 裁剪或挑选后的图片宽度。 */
  width: number;
  /** 裁剪或挑选后的图片高度。 */
  height: number;
  /** 原始文件名。 */
  fileName?: string;
  /** MIME 类型。 */
  mimeType?: string | null;
  /** 资产来源。 */
  source?: DiyDraftAsset['source'];
};

/**
 * 确保 DIY 草稿根目录存在。
 */
function ensureDraftRootDirectory() {
  const directory = getDraftRootDirectory();
  directory.create({ intermediates: true, idempotent: true });
  return directory;
}

/**
 * 确保指定草稿目录与素材目录存在。
 */
function ensureDraftDirectories(draftId: string) {
  ensureDraftRootDirectory();
  const draftDirectory = getDraftDirectory(draftId);
  draftDirectory.create({ intermediates: true, idempotent: true });
  const assetsDirectory = getDraftAssetsDirectory(draftId);
  assetsDirectory.create({ intermediates: true, idempotent: true });

  return {
    draftDirectory,
    assetsDirectory,
  };
}

/**
 * 安全读取草稿索引。
 */
export async function readDiyDraftIndex() {
  const raw = await AsyncStorage.getItem(DIY_DRAFT_INDEX_STORAGE_KEY);

  if (!raw) {
    return [] as DiyDraftIndexItem[];
  }

  try {
    const parsed = JSON.parse(raw) as DiyDraftIndexItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * 删除指定草稿，并同步清理索引和当前激活态。
 */
export async function deleteDiyDraft(draftId: string) {
  const draftDirectory = getDraftDirectory(draftId);

  if (draftDirectory.exists) {
    draftDirectory.delete();
  }

  const items = await readDiyDraftIndex();
  const nextItems = items.filter((item) => item.draftId !== draftId);
  await writeDiyDraftIndex(nextItems);

  const activeDraftId = await getActiveDiyDraftId();

  if (activeDraftId === draftId) {
    if (nextItems[0]?.draftId) {
      await setActiveDiyDraftId(nextItems[0].draftId);
    } else {
      await clearActiveDiyDraftId();
    }
  }
}

/**
 * 写回草稿索引。
 */
async function writeDiyDraftIndex(items: DiyDraftIndexItem[]) {
  await AsyncStorage.setItem(DIY_DRAFT_INDEX_STORAGE_KEY, JSON.stringify(items));
}

/**
 * 读取当前激活中的 DIY 草稿 ID。
 */
export async function getActiveDiyDraftId() {
  const draftId = await AsyncStorage.getItem(DIY_ACTIVE_DRAFT_STORAGE_KEY);
  return draftId?.trim() ? draftId.trim() : null;
}

/**
 * 设置当前激活中的 DIY 草稿 ID。
 */
export async function setActiveDiyDraftId(draftId: string) {
  await AsyncStorage.setItem(DIY_ACTIVE_DRAFT_STORAGE_KEY, draftId);
  return draftId;
}

/**
 * 清空当前激活中的 DIY 草稿 ID。
 */
export async function clearActiveDiyDraftId() {
  await AsyncStorage.removeItem(DIY_ACTIVE_DRAFT_STORAGE_KEY);
}

/**
 * 根据草稿内容生成索引项。
 */
function buildDraftIndexItem(draft: DiyDraft): DiyDraftIndexItem {
  return {
    draftId: draft.draftId,
    brandName: draft.product.brandName,
    modelName: draft.product.modelName,
    updatedAt: draft.updatedAt,
    status: draft.status,
    hasEditorContent: draft.summary.hasEditorContent,
    coverPreviewUri: draft.summary.coverPreviewUri,
  };
}

/**
 * 将草稿更新到索引中。
 */
async function upsertDraftIndex(draft: DiyDraft) {
  const items = await readDiyDraftIndex();
  const nextItem = buildDraftIndexItem(draft);
  const nextItems = items.filter((item) => item.draftId !== draft.draftId);

  nextItems.unshift(nextItem);
  await writeDiyDraftIndex(nextItems);
}

/**
 * 保存草稿到本地 JSON。
 */
export async function saveDiyDraft(draft: DiyDraft) {
  const nextDraft = cloneDraft(draft);
  nextDraft.schemaVersion = DIY_DRAFT_SCHEMA_VERSION;
  nextDraft.updatedAt = nextDraft.updatedAt || createNowIsoString();
  nextDraft.summary = buildDraftSummary(nextDraft);

  ensureDraftDirectories(nextDraft.draftId);
  const file = getDraftFile(nextDraft.draftId);

  if (!file.exists) {
    file.create({ intermediates: true, overwrite: true });
  }

  file.write(JSON.stringify(nextDraft, null, 2));
  await upsertDraftIndex(nextDraft);

  return nextDraft;
}

/**
 * 读取本地草稿。
 */
export async function loadDiyDraft(draftId: string) {
  const file = getDraftFile(draftId);

  if (!file.exists) {
    return null;
  }

  try {
    const raw = await file.text();
    const parsed = JSON.parse(raw) as DiyDraft;

    if (!parsed?.draftId) {
      return null;
    }

    const normalizedDraft: DiyDraft = {
      ...parsed,
      schemaVersion: DIY_DRAFT_SCHEMA_VERSION,
      summary: buildDraftSummary(parsed),
    };

    return normalizedDraft;
  } catch {
    return null;
  }
}

/**
 * 创建新的 DIY 草稿并立即保存。
 */
export async function createDiyDraft(params: {
  draftId?: string;
  modelName: string;
  brandName?: string;
}) {
  const draft = createEmptyDraft(params);
  return saveDiyDraft(draft);
}

/**
 * 按草稿 ID 加载；若不存在则创建新草稿。
 */
export async function loadOrCreateDiyDraft(params: {
  draftId?: string;
  modelName: string;
  brandName?: string;
}) {
  if (params.draftId) {
    const existingDraft = await loadDiyDraft(params.draftId);

    if (existingDraft) {
      return existingDraft;
    }
  }

  return createDiyDraft(params);
}

/**
 * 解析当前会话应当使用的 DIY 草稿。
 * 优先顺序为：显式 draftId -> 当前 activeDraftId -> 按机型新建草稿。
 * 若提供了机型信息，会优先确保当前草稿与该机型一致，避免误用旧草稿。
 */
export async function resolveDiyDraftSession(params: {
  draftId?: string;
  modelName?: string;
  brandName?: string;
  createIfMissing?: boolean;
}) {
  const normalizedModelName = params.modelName?.trim();
  const normalizedBrandName = params.brandName?.trim() || undefined;

  if (params.draftId) {
    const explicitDraft = await loadDiyDraft(params.draftId);

    if (explicitDraft) {
      await setActiveDiyDraftId(explicitDraft.draftId);
      return explicitDraft;
    }
  }

  const activeDraftId = await getActiveDiyDraftId();

  if (activeDraftId) {
    const activeDraft = await loadDiyDraft(activeDraftId);

    if (activeDraft) {
      const modelMatches =
        !normalizedModelName || activeDraft.product.modelName === normalizedModelName;
      const brandMatches =
        !normalizedBrandName || activeDraft.product.brandName === normalizedBrandName;

      if (modelMatches && brandMatches) {
        await setActiveDiyDraftId(activeDraft.draftId);
        return activeDraft;
      }
    }
  }

  const draftIndex = await readDiyDraftIndex();

  if (normalizedModelName) {
    const matchedDraftId = draftIndex.find((item) => {
      const modelMatches = item.modelName === normalizedModelName;
      const brandMatches =
        !normalizedBrandName || item.brandName === normalizedBrandName;

      return modelMatches && brandMatches;
    })?.draftId;

    if (matchedDraftId) {
      const matchedDraft = await loadDiyDraft(matchedDraftId);

      if (matchedDraft) {
        await setActiveDiyDraftId(matchedDraft.draftId);
        return matchedDraft;
      }
    }

    if (params.createIfMissing !== false) {
      const createdDraft = await createDiyDraft({
        modelName: normalizedModelName,
        brandName: normalizedBrandName,
      });
      await setActiveDiyDraftId(createdDraft.draftId);
      return createdDraft;
    }

    return null;
  }

  const firstIndexedDraftId = draftIndex[0]?.draftId;

  if (firstIndexedDraftId) {
    const firstIndexedDraft = await loadDiyDraft(firstIndexedDraftId);

    if (firstIndexedDraft) {
      await setActiveDiyDraftId(firstIndexedDraft.draftId);
      return firstIndexedDraft;
    }
  }

  return null;
}

/**
 * 更新草稿中的商品选择信息。
 */
export async function updateDraftProductSelection(
  draftId: string,
  patch: Partial<DiyDraftProduct>
) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  const nextProduct = {
    ...draft.product,
    ...patch,
  };
  const shouldInvalidateRenderedPreview =
    (patch.effectKey !== undefined && patch.effectKey !== draft.product.effectKey) ||
    (patch.materialKey !== undefined && patch.materialKey !== draft.product.materialKey) ||
    (patch.materialVariantKey !== undefined &&
      patch.materialVariantKey !== draft.product.materialVariantKey);

  draft.product = nextProduct;

  if (shouldInvalidateRenderedPreview) {
    draft.renderedPreviewUri = undefined;
    draft.status = 'editing';
  }

  return saveDiyDraft(draft);
}

/**
 * 清空草稿中的设计内容，但保留草稿与机型信息。
 */
export async function clearDraftDesign(draftId: string) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  draft.scenes.background.elements = [];
  draft.scenes.background.backgroundOpacity = 1;
  draft.scenes.foreground.elements = [];
  draft.scenes.foreground.backgroundOpacity = 1;
  draft.assets = [];
  draft.renderedPreviewUri = undefined;
  draft.product.effectKey = undefined;
  draft.product.effectLabel = undefined;
  draft.product.materialKey = undefined;
  draft.product.materialLabel = undefined;
  draft.product.materialVariantKey = undefined;
  draft.product.materialVariantLabel = undefined;
  draft.activeScene = 'background';
  draft.status = 'editing';
  const assetsDirectory = getDraftAssetsDirectory(draftId);

  if (assetsDirectory.exists) {
    assetsDirectory.delete();
    assetsDirectory.create({ intermediates: true, idempotent: true });
  }

  return saveDiyDraft(draft);
}

/**
 * 切换当前工作区的手机型号，并清空已有选择与编辑数据。
 * 该操作会保留原草稿 ID，使顶部 tab 仍然是同一个工作区。
 */
export async function replaceDraftDevice(
  draftId: string,
  params: {
    modelName: string;
    brandName?: string;
  }
) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  draft.product.brandName = params.brandName;
  draft.product.modelName = params.modelName;
  draft.product.effectKey = undefined;
  draft.product.effectLabel = undefined;
  draft.product.materialKey = undefined;
  draft.product.materialLabel = undefined;
  draft.product.materialVariantKey = undefined;
  draft.product.materialVariantLabel = undefined;
  draft.scenes.background.elements = [];
  draft.scenes.background.backgroundOpacity = 1;
  draft.scenes.foreground.elements = [];
  draft.scenes.foreground.backgroundOpacity = 1;
  draft.assets = [];
  draft.renderedPreviewUri = undefined;
  draft.activeScene = 'background';
  draft.status = 'editing';
  const assetsDirectory = getDraftAssetsDirectory(draftId);

  if (assetsDirectory.exists) {
    assetsDirectory.delete();
    assetsDirectory.create({ intermediates: true, idempotent: true });
  }

  return saveDiyDraft(draft);
}

/**
 * 推断图片文件扩展名。
 */
function resolveAssetExtension(params: {
  fileName?: string;
  mimeType?: string | null;
  uri?: string;
}) {
  const fileName = params.fileName ?? '';
  const matchedExtension = fileName.match(/\.[a-zA-Z0-9]+$/)?.[0];

  if (matchedExtension) {
    return matchedExtension;
  }

  if (params.uri) {
    const uriExtension = params.uri.match(/\.[a-zA-Z0-9]+(?=([?#]|$))/)?.[0];

    if (uriExtension) {
      return uriExtension;
    }
  }

  if (params.mimeType?.includes('png')) {
    return '.png';
  }

  if (params.mimeType?.includes('webp')) {
    return '.webp';
  }

  return '.jpg';
}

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
  });
}

/**
 * 将任意本地图片复制到草稿沙盒目录。
 * 该方法用于承接系统相册原图和裁剪后的新图片。
 */
export async function copyLocalImageToDraft(draftId: string, asset: LocalDraftAssetInput) {
  const { assetsDirectory } = ensureDraftDirectories(draftId);
  const extension = resolveAssetExtension(asset);
  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${extension}`;
  const targetFile = new File(assetsDirectory, fileName);

  if (targetFile.exists) {
    targetFile.delete();
  }

  new File(asset.uri).copy(targetFile);
  const savedAsset: DiyDraftAsset = {
    id: createDiyId('asset'),
    fileName,
    uri: targetFile.uri,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    source: asset.source ?? 'generated',
    createdAt: createNowIsoString(),
  };

  return savedAsset;
}

/**
 * 将图片资产直接插入指定草稿和场景。
 * 该方法用于裁剪页确认后，把结果落到 DIY 编辑器草稿中。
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
}) {
  const draft = await loadDiyDraft(params.draftId);

  if (!draft) {
    return null;
  }

  const savedAsset = await copyLocalImageToDraft(params.draftId, params.asset);
  const scene = draft.scenes[params.scene];
  const nextElement = createImageLikeElement({
    type: params.type ?? 'image',
    scene: params.scene,
    name: params.name || params.asset.fileName || '图片',
    assetId: savedAsset.id,
    width: savedAsset.width,
    height: savedAsset.height,
    zIndex: getNextZIndex(scene),
  });

  draft.assets.unshift(savedAsset);
  draft.scenes[params.scene].elements.push(nextElement);
  draft.activeScene = params.scene;
  draft.renderedPreviewUri = undefined;
  draft.status = 'editing';
  draft.updatedAt = createNowIsoString();

  const savedDraft = await saveDiyDraft(draft);

  return {
    draft: savedDraft,
    asset: savedAsset,
    elementId: nextElement.id,
  };
}
