import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { Image } from 'react-native';

import { getAccessToken, unwrapApiResult } from '@/api';
import { userCutoutApi } from '@/api/modules';
import {
  createMultipartFilePart,
  deleteDirectoryIfExists,
  deleteFileIfExists,
  ensureDirectory,
  getDocumentDirectory,
  IS_WEB,
  readFileBytes,
  recreateDirectory,
} from '@/utils/file-system';
import { normalizeDeviceModelForMatch } from '@/utils/normalize-device-model';
import { extractRemoteArray, readRemoteNumber, readRemoteString } from '@/utils/remote-data';

import {
  DIY_ACTIVE_DRAFT_STORAGE_KEY,
  DIY_DEFAULT_DUAL_BACKGROUND_OPACITY,
  DIY_DRAFT_INDEX_STORAGE_KEY,
  DIY_DRAFT_ROOT_DIR,
  DIY_DRAFT_SCHEMA_STORAGE_KEY,
  DIY_DRAFT_SCHEMA_VERSION,
  DIY_MAX_TOTAL_ELEMENTS,
} from './constants';
import type {
  DiyCraftMode,
  DiyDraft,
  DiyDraftAsset,
  DiyDraftAssetKind,
  DiyDraftColorVariant,
  DiyDraftIndexItem,
  DiyDraftProduct,
  DiySceneKey,
} from './types';
import {
  buildDraftSummary,
  cloneDraft,
  createDiyId,
  createEmptyDraft,
  resetDraftFactoryComposite,
  createImageLikeElement,
  createNowIsoString,
  canAddDiyElement,
} from './utils';

/**
 * 同一草稿的保存必须串行，避免自动保存的旧快照晚于新快照写回文件。
 */
const draftSaveQueues = new Map<string, Promise<unknown>>();
let draftStorageGeneration = 0;
const clearedDraftIds = new Set<string>();
let draftSchemaReadyTask: Promise<void> | null = null;

/**
 * 获取 DIY 草稿根目录。
 */
function getDraftRootDirectory() {
  return getDocumentDirectory(DIY_DRAFT_ROOT_DIR);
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

type RemoteCutoutItem = {
  remoteId?: string;
  remoteUri?: string;
  fileName?: string;
  width?: number;
  height?: number;
};

const CUTOUT_UPLOAD_MAX_FILE_BYTES = 1024 * 1024;
const CUTOUT_UPLOAD_MAX_DIMENSION = 1999;
const CUTOUT_UPLOAD_COMPRESS_STEPS = [0.86, 0.74, 0.62, 0.5, 0.38, 0.28];
const CUTOUT_UPLOAD_RESIZE_RATIO = 0.85;
const CUTOUT_UPLOAD_MIN_DIMENSION = 200;

function getDraftStorageKey(draftId: string) {
  return `${DIY_DRAFT_ROOT_DIR}:${draftId}`;
}

/**
 * 确保 DIY 草稿根目录存在。
 */
function ensureDraftRootDirectory() {
  if (IS_WEB) {
    return null;
  }

  const directory = getDraftRootDirectory();
  ensureDirectory(directory);
  return directory;
}

/**
 * 确保指定草稿目录与素材目录存在。
 */
function ensureDraftDirectories(draftId: string):
  | {
      draftDirectory: Directory;
      assetsDirectory: Directory;
    }
  | {
      draftDirectory: null;
      assetsDirectory: null;
    } {
  if (IS_WEB) {
    return {
      draftDirectory: null,
      assetsDirectory: null,
    };
  }

  ensureDraftRootDirectory();
  const draftDirectory = getDraftDirectory(draftId);
  ensureDirectory(draftDirectory);
  const assetsDirectory = getDraftAssetsDirectory(draftId);
  ensureDirectory(assetsDirectory);

  return {
    draftDirectory,
    assetsDirectory,
  };
}

function parseStoredDiyDraftIndex(raw?: string | null) {
  if (!raw) {
    return [] as DiyDraftIndexItem[];
  }

  try {
    const parsed = JSON.parse(raw) as DiyDraftIndexItem[];
    return Array.isArray(parsed) ? parsed.filter((item) => Boolean(item?.draftId)) : [];
  } catch {
    return [];
  }
}

/**
 * 从持久化存储中读取原始草稿索引。
 * 第一代生产包只使用设备级固定 key，不兼容历史账号/访客作用域。
 */
async function readStoredDiyDraftIndex() {
  const raw = await AsyncStorage.getItem(DIY_DRAFT_INDEX_STORAGE_KEY);
  return parseStoredDiyDraftIndex(raw);
}

/**
 * 开发期草稿不做跨结构迁移。结构版本变化时一次性清理旧草稿，
 * 保留账号、订单、模型和公共资源缓存。
 */
async function ensureCurrentDiyDraftSchema() {
  if (!draftSchemaReadyTask) {
    draftSchemaReadyTask = (async () => {
      const storedVersion = await AsyncStorage.getItem(DIY_DRAFT_SCHEMA_STORAGE_KEY);

      if (storedVersion === String(DIY_DRAFT_SCHEMA_VERSION)) {
        return;
      }

      await clearAllDiyDrafts();
      await AsyncStorage.setItem(
        DIY_DRAFT_SCHEMA_STORAGE_KEY,
        String(DIY_DRAFT_SCHEMA_VERSION)
      );
    })().catch((error) => {
      draftSchemaReadyTask = null;
      throw error;
    });
  }

  return draftSchemaReadyTask;
}

/**
 * 删除某个草稿目录。
 * 仅负责文件层面的清理，不处理索引和激活态。
 */
function deleteDraftDirectory(draftId: string) {
  if (IS_WEB) {
    void AsyncStorage.removeItem(getDraftStorageKey(draftId));
    return;
  }

  deleteDirectoryIfExists(getDraftDirectory(draftId));
}

function resetDraftAssetsDirectory(draftId: string) {
  if (IS_WEB) {
    return;
  }

  const assetsDirectory = getDraftAssetsDirectory(draftId);
  recreateDirectory(assetsDirectory);
}

/**
 * 将已有文件复制到目标草稿目录。
 * 复制失败时会回退为原 URI，避免因为单个文件缺失导致整次复制中断。
 */
function copyDraftFileToDirectory(params: {
  /** 原文件地址。 */
  sourceUri?: string;
  /** 目标目录。 */
  directory: Directory | null;
  /** 目标文件名。 */
  fileName: string;
}) {
  if (!params.sourceUri || !params.directory) {
    return undefined;
  }

  try {
    const sourceFile = new File(params.sourceUri);

    if (!sourceFile.exists) {
      return undefined;
    }

    const targetFile = new File(params.directory, params.fileName);

    if (sourceFile.uri === targetFile.uri) {
      return targetFile.uri;
    }

    if (targetFile.exists) {
      targetFile.delete();
    }

    sourceFile.copy(targetFile);
    return targetFile.uri;
  } catch {
    return params.sourceUri;
  }
}

function persistDraftRenderedImages(draft: DiyDraft, draftDirectory: Directory | null) {
  if (!draftDirectory) {
    return;
  }

  const persistImage = (sourceUri: string | undefined, filePrefix: string) => {
    if (!sourceUri || sourceUri.startsWith('data:')) {
      return sourceUri;
    }

    // Reusing one file URI makes React Native Image and the WebView texture cache retain stale pixels.
    if (sourceUri.startsWith(draftDirectory.uri)) {
      return sourceUri;
    }

    return (
      copyDraftFileToDirectory({
        sourceUri,
        directory: draftDirectory,
        fileName: `${filePrefix}_${Date.now()}${resolveAssetExtension({ uri: sourceUri })}`,
      }) ?? sourceUri
    );
  };

  draft.renderedPreviewUri = persistImage(draft.renderedPreviewUri, 'rendered_preview');
  draft.printImg1Uri = persistImage(draft.printImg1Uri, 'print_img_1');
  draft.printImg2Uri = persistImage(draft.printImg2Uri, 'print_img_2');
}

/**
 * 导出图始终以当前草稿目录里的版本化副本为准。
 * captureRef 的临时 URI 在杀进程后会失效，因此只恢复当前结构保存的文件名。
 */
function restorePersistedDraftRenderedImages(draft: DiyDraft) {
  if (IS_WEB) {
    return;
  }

  const draftDirectory = getDraftDirectory(draft.draftId);
  const resolveCurrentDraftFile = (fileName?: string) => {
    if (!fileName) {
      return undefined;
    }

    const file = new File(draftDirectory, fileName);
    return file.exists ? file.uri : undefined;
  };
  const resolvePersistedUri = (fallbackUri?: string) => {
    try {
      if (!fallbackUri) {
        return undefined;
      }

      const currentFile = new File(fallbackUri);
      if (currentFile.exists) {
        return currentFile.uri;
      }

      const versionedFileName = decodeURIComponent(
        fallbackUri.split(/[?#]/, 1)[0]?.split('/').pop() ?? ''
      );

      return resolveCurrentDraftFile(versionedFileName);
    } catch {
      return undefined;
    }
  };

  draft.renderedPreviewUri = resolvePersistedUri(draft.renderedPreviewUri);
  draft.printImg1Uri = resolvePersistedUri(draft.printImg1Uri);
  draft.printImg2Uri = resolvePersistedUri(draft.printImg2Uri);

  const assetsDirectory = getDraftAssetsDirectory(draft.draftId);
  draft.assets = draft.assets.map((asset) => {
    try {
      const currentFile = new File(asset.uri);
      if (currentFile.exists) {
        return asset;
      }

      const assetFileName = asset.fileName || decodeURIComponent(
        asset.uri.split(/[?#]/, 1)[0]?.split('/').pop() ?? ''
      );
      const persistedFile = assetFileName ? new File(assetsDirectory, assetFileName) : undefined;

      return persistedFile?.exists
        ? { ...asset, uri: persistedFile.uri }
        : asset;
    } catch {
      return asset;
    }
  });
}

/**
 * 判断草稿 JSON 是否符合当前项目要求的最小结构。
 */
function isValidDiyDraftShape(parsed?: DiyDraft | null): parsed is DiyDraft {
  return Boolean(
    parsed?.draftId &&
      parsed.product?.craftMode &&
      parsed.scenes?.background &&
      parsed.scenes?.foreground &&
      Array.isArray(parsed.assets) &&
      !parsed.assets.some((item) => !item?.id || !item.kind)
  );
}

function normalizeDiySceneKey(value?: string): DiySceneKey | undefined {
  return value === 'background' || value === 'foreground' ? value : undefined;
}

function clearDraftRenderedImages(draft: DiyDraft) {
  draft.renderedPreviewUri = undefined;
  draft.renderedPreviewRemoteUri = undefined;
  draft.printImg1Uri = undefined;
  draft.printImg1RemoteUri = undefined;
  draft.printImg2Uri = undefined;
  draft.printImg2RemoteUri = undefined;
  // 印刷图一旦失效,基于它合成的工厂合成图必然同样失效。
  // 集中在此清空,避免修改点遗漏导致订单确认页复用上次合成的旧成图。
  resetDraftFactoryComposite(draft);
}

/**
 * 清空依赖商品选择的 DIY 编辑内容与派生文件。
 */
function clearDraftEditorContent(draft: DiyDraft) {
  draft.scenes.background.elements = [];
  draft.scenes.background.backgroundOpacity = 1;
  draft.scenes.foreground.elements = [];
  draft.scenes.foreground.backgroundOpacity =
    draft.product.craftMode === 'dual' ? DIY_DEFAULT_DUAL_BACKGROUND_OPACITY : 1;
  draft.assets = [];
  clearDraftRenderedImages(draft);
  draft.factoryTifStatus = 'idle';
  draft.factoryTifUri = undefined;
  draft.factoryTifGeneratedAt = undefined;
  draft.factoryTifTemplateKey = undefined;
  draft.factoryTifError = undefined;
  // factoryComposite* 已由 clearDraftRenderedImages -> resetDraftFactoryComposite 统一清空。
  draft.pendingCutoutAssetId = undefined;
  draft.pendingCutoutSceneKey = undefined;
  draft.activeScene = draft.product.craftMode === 'dual' ? 'background' : 'foreground';
  draft.status = 'editing';
  resetDraftAssetsDirectory(draft.draftId);
}

function clearDraftMaterialSelection(draft: DiyDraft) {
  draft.product.materialKey = undefined;
  draft.product.materialId = undefined;
  draft.product.materialLabel = undefined;
  draft.product.materialCasePrice = undefined;
  draft.product.materialRingPrice = undefined;
  draft.product.materialPrice = undefined;
  draft.product.materialVariantKey = undefined;
  draft.product.materialVariantLabel = undefined;
  draft.product.caseMaterialImageUri = undefined;
}

type DiyDraftModelPatch = Pick<
  DiyDraftProduct,
  | 'brandId'
  | 'brandName'
  | 'brandLogoUri'
  | 'modelId'
  | 'modelName'
  | 'colorVariants'
  | 'activeColorVariantId'
  | 'caseBaseImageUri'
  | 'caseBackImageUri'
  | 'caseMaterialImageUri'
  | 'caseLineImageUri'
  | 'caseRingImageUri'
  | 'caseKnifeImageUri'
  | 'caseKnifeRingImageUri'
  | 'caseMaskImageUri'
  | 'caseModelGlbUri'
>;

function applyLatestDraftModelAssets(draft: DiyDraft, patch: Partial<DiyDraftModelPatch>) {
  let changed = false;
  let shouldInvalidateRenderedImages = false;
  const updateField = <Key extends keyof DiyDraftModelPatch>(
    key: Key,
    affectsRenderedImages: boolean
  ) => {
    const nextValue = patch[key];

    // Existing drafts are product snapshots. Catalog refreshes may rotate remote URLs,
    // but must not invalidate a user's persisted editor output or home thumbnail.
    if (nextValue === undefined || draft.product[key] !== undefined) {
      return;
    }

    draft.product[key] = nextValue;
    changed = true;

    if (affectsRenderedImages) {
      shouldInvalidateRenderedImages = true;
    }
  };

  updateField('brandId', false);
  updateField('brandName', false);
  updateField('brandLogoUri', false);
  updateField('modelId', false);
  updateField('modelName', false);
  // 颜色变体:仅给旧草稿补齐缺失数据，不覆盖已有快照，也不影响渲染产物；
  // 用户主动切换变体走 updateDraftProductSelection，由它负责失效旧成图。
  {
    const nextColorVariants = patch.colorVariants;
    if (nextColorVariants && nextColorVariants.length > 0 && !draft.product.colorVariants) {
      draft.product.colorVariants = nextColorVariants;
      changed = true;
    }
    const nextActiveColorVariantId = patch.activeColorVariantId;
    if (
      nextActiveColorVariantId &&
      !draft.product.activeColorVariantId &&
      draft.product.colorVariants?.some((item) => item.id === nextActiveColorVariantId)
    ) {
      draft.product.activeColorVariantId = nextActiveColorVariantId;
      changed = true;
    }
  }
  updateField('caseBaseImageUri', true);
  updateField('caseBackImageUri', true);
  updateField('caseMaterialImageUri', true);
  // 线稿图例外:只作为编辑底图与导出分辨率基准,不参与渲染产物;
  // 换线稿/目录刷新后必须跟随最新 URL,否则导出会按旧线稿尺寸生成印刷图(分辨率错误)。
  let compositeRelevantAssetChanged = false;
  {
    const nextLineImageUri = patch.caseLineImageUri;
    if (nextLineImageUri && nextLineImageUri !== draft.product.caseLineImageUri) {
      draft.product.caseLineImageUri = nextLineImageUri;
      changed = true;
      compositeRelevantAssetChanged = true;
    }
  }
  // 磁环线稿同样是目录资源。刷新时允许补齐旧草稿，保留既有地址保证已保存预览稳定。
  updateField('caseRingImageUri', false);
  // 定位图例外:决定工厂印刷合成产物内容,目录刷新后必须跟随最新 URL,不能走快照保护。
  {
    const nextKnifeImageUri = patch.caseKnifeImageUri;
    if (nextKnifeImageUri && nextKnifeImageUri !== draft.product.caseKnifeImageUri) {
      draft.product.caseKnifeImageUri = nextKnifeImageUri;
      changed = true;
      compositeRelevantAssetChanged = true;
    }
    const nextKnifeRingImageUri = patch.caseKnifeRingImageUri;
    if (nextKnifeRingImageUri && nextKnifeRingImageUri !== draft.product.caseKnifeRingImageUri) {
      draft.product.caseKnifeRingImageUri = nextKnifeRingImageUri;
      changed = true;
      compositeRelevantAssetChanged = true;
    }
  }
  updateField('caseMaskImageUri', true);
  updateField('caseModelGlbUri', true);

  if (!changed) {
    return false;
  }

  // 线稿/定位图变化只影响工厂合成产物,不应连带清掉用户已有的印刷/预览导出;
  // 这里仅重置合成状态,使订单确认页按新输入重新合成,而不是复用旧定位图/旧尺寸的成图。
  if (compositeRelevantAssetChanged) {
    resetDraftFactoryComposite(draft);
  }

  if (shouldInvalidateRenderedImages) {
    clearDraftRenderedImages(draft);
    draft.status = 'editing';
  }

  draft.updatedAt = createNowIsoString();
  return true;
}

async function refreshDraftModelAssets(
  draft: DiyDraft,
  patch: Partial<DiyDraftModelPatch>
) {
  if (!applyLatestDraftModelAssets(draft, patch)) {
    return draft;
  }

  return saveDiyDraft(draft);
}

/**
 * 读取当前设备草稿索引。
 * 索引本身已经包含首页展示所需字段，这里不再逐个解析完整草稿文件，
 * 避免草稿数量和图片数据量直接阻塞首页与保存链路。
 */
export async function readDiyDraftIndex() {
  await ensureCurrentDiyDraftSchema();
  const storedItems = await readStoredDiyDraftIndex();
  const nextItems: DiyDraftIndexItem[] = [];
  const seenDraftIds = new Set<string>();

  for (const item of storedItems) {
    if (!item?.draftId || seenDraftIds.has(item.draftId)) {
      continue;
    }

    seenDraftIds.add(item.draftId);
    nextItems.push(item);
  }

  if (JSON.stringify(storedItems) !== JSON.stringify(nextItems)) {
    await writeDiyDraftIndex(nextItems);
  }

  const activeDraftId = await getActiveDiyDraftId();

  if (activeDraftId && !nextItems.some((item) => item.draftId === activeDraftId)) {
    if (nextItems[0]?.draftId) {
      await setActiveDiyDraftId(nextItems[0].draftId);
    } else {
      await clearActiveDiyDraftId();
    }
  }

  return nextItems;
}

/**
 * 删除指定草稿，并同步清理索引和当前激活态。
 */
export async function deleteDiyDraft(draftId: string) {
  if (!(await isDraftIdInCurrentScope(draftId))) {
    return;
  }

  deleteDraftDirectory(draftId);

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
 * 复制指定草稿，生成一份新的独立设计副本。
 * 新副本会重新分配草稿 ID、元素 ID、素材 ID，并复制所有本地资源文件。
 */
export async function duplicateDiyDraft(draftId: string) {
  const sourceDraft = await loadDiyDraft(draftId);

  if (!sourceDraft) {
    return null;
  }

  const now = createNowIsoString();
  const nextDraftId = createDiyId('draft');
  const nextDraft = cloneDraft(sourceDraft);
  const { draftDirectory, assetsDirectory } = ensureDraftDirectories(nextDraftId);
  const assetIdMap = new Map<string, string>();

  nextDraft.draftId = nextDraftId;
  nextDraft.createdAt = now;
  nextDraft.updatedAt = now;
  nextDraft.status = 'editing';

  const duplicatedAssets = nextDraft.assets.map((asset, index) => {
    const nextAssetId = createDiyId('asset');
    const nextFileName = asset.fileName || `asset_${index}${resolveAssetExtension({ uri: asset.uri, mimeType: asset.mimeType })}`;

    assetIdMap.set(asset.id, nextAssetId);

    return {
      ...asset,
      id: nextAssetId,
      fileName: nextFileName,
      uri:
        copyDraftFileToDirectory({
          sourceUri: asset.uri,
          directory: assetsDirectory,
          fileName: nextFileName,
        }) ?? asset.uri,
      createdAt: now,
    };
  });

  nextDraft.assets = duplicatedAssets.map((asset) => ({
    ...asset,
    derivedFromAssetId: asset.derivedFromAssetId
      ? assetIdMap.get(asset.derivedFromAssetId) ?? asset.derivedFromAssetId
      : asset.derivedFromAssetId,
  }));

  nextDraft.scenes.background.elements = nextDraft.scenes.background.elements.map((element) => {
    if (element.type === 'image' || element.type === 'cutout') {
      return {
        ...element,
        id: createDiyId(element.type),
        assetId: assetIdMap.get(element.assetId) ?? element.assetId,
        createdAt: now,
        updatedAt: now,
      };
    }

    return {
      ...element,
      id: createDiyId(element.type),
      createdAt: now,
      updatedAt: now,
    };
  });

  nextDraft.scenes.foreground.elements = nextDraft.scenes.foreground.elements.map((element) => {
    if (element.type === 'image' || element.type === 'cutout') {
      return {
        ...element,
        id: createDiyId(element.type),
        assetId: assetIdMap.get(element.assetId) ?? element.assetId,
        createdAt: now,
        updatedAt: now,
      };
    }

    return {
      ...element,
      id: createDiyId(element.type),
      createdAt: now,
      updatedAt: now,
    };
  });

  nextDraft.pendingCutoutAssetId = nextDraft.pendingCutoutAssetId
    ? assetIdMap.get(nextDraft.pendingCutoutAssetId) ?? nextDraft.pendingCutoutAssetId
    : undefined;
  if (nextDraft.renderedPreviewUri) {
    const previewExtension = resolveAssetExtension({ uri: nextDraft.renderedPreviewUri });
    nextDraft.renderedPreviewUri =
      copyDraftFileToDirectory({
        sourceUri: nextDraft.renderedPreviewUri,
        directory: draftDirectory,
        fileName: `rendered_preview${previewExtension}`,
      }) ?? nextDraft.renderedPreviewUri;
  }
  if (nextDraft.printImg1Uri) {
    nextDraft.printImg1Uri =
      copyDraftFileToDirectory({
        sourceUri: nextDraft.printImg1Uri,
        directory: draftDirectory,
        fileName: `print_img_1${resolveAssetExtension({ uri: nextDraft.printImg1Uri })}`,
      }) ?? nextDraft.printImg1Uri;
  }
  if (nextDraft.printImg2Uri) {
    nextDraft.printImg2Uri =
      copyDraftFileToDirectory({
        sourceUri: nextDraft.printImg2Uri,
        directory: draftDirectory,
        fileName: `print_img_2${resolveAssetExtension({ uri: nextDraft.printImg2Uri })}`,
      }) ?? nextDraft.printImg2Uri;
  }
  return saveDiyDraft(nextDraft);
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
 * 清除当前设备上的全部 DIY 草稿。
 * 账号注销时必须等待已排队的保存结束，并阻止旧编辑器回调在清理后写回草稿。
 */
export async function clearAllDiyDrafts() {
  const cleanupGeneration = draftStorageGeneration + 1;
  draftStorageGeneration = cleanupGeneration;

  const indexedDraftIds = (await readStoredDiyDraftIndex()).map((item) => item.draftId);
  indexedDraftIds.forEach((draftId) => clearedDraftIds.add(draftId));
  draftSaveQueues.forEach((_task, draftId) => clearedDraftIds.add(draftId));

  const pendingSaves = [...draftSaveQueues.values()];
  if (pendingSaves.length > 0) {
    await Promise.all(pendingSaves.map((task) => task.catch(() => undefined)));
  }

  const storageKeys = await AsyncStorage.getAllKeys();
  const draftKeys = storageKeys.filter(
    (key) =>
      key === DIY_ACTIVE_DRAFT_STORAGE_KEY ||
      key === DIY_DRAFT_INDEX_STORAGE_KEY ||
      key.startsWith(`${DIY_DRAFT_ROOT_DIR}:`)
  );

  if (draftKeys.length > 0) {
    await AsyncStorage.multiRemove(draftKeys);
  }

  if (!IS_WEB) {
    deleteDirectoryIfExists(getDraftRootDirectory());
  }
}

/**
 * 根据草稿内容生成索引项。
 */
function buildDraftIndexItem(draft: DiyDraft): DiyDraftIndexItem {
  return {
    draftId: draft.draftId,
    brandName: draft.product.brandName,
    brandLogoUri: draft.product.brandLogoUri,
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
  const existingIndex = items.findIndex((item) => item.draftId === draft.draftId);
  const nextItems = [...items];

  if (existingIndex >= 0) {
    // 保存已有设计只更新原位置，不能因为编辑时间变化打乱用户的机型 Tab 顺序。
    nextItems[existingIndex] = nextItem;
  } else {
    // 新设计追加到末尾；创建完成后页面会单独切换 activeDraftId。
    nextItems.push(nextItem);
  }

  await writeDiyDraftIndex(nextItems);
}

/**
 * 保存草稿到本地 JSON。
 */
export async function saveDiyDraft(draft: DiyDraft) {
  const draftId = draft.draftId;
  const saveGeneration = draftStorageGeneration;

  if (clearedDraftIds.has(draftId)) {
    return cloneDraft(draft);
  }

  const previousSave = draftSaveQueues.get(draftId) ?? Promise.resolve();
  const saveTask = previousSave.catch(() => undefined).then(async () => {
    // 账号注销清理后，旧页面/定时器的草稿快照不得重新落盘。
    if (saveGeneration !== draftStorageGeneration || clearedDraftIds.has(draftId)) {
      return cloneDraft(draft);
    }

    const nextDraft = cloneDraft(draft);
    nextDraft.schemaVersion = DIY_DRAFT_SCHEMA_VERSION;
    nextDraft.updatedAt = nextDraft.updatedAt || createNowIsoString();
    nextDraft.summary = buildDraftSummary(nextDraft);

    if (IS_WEB) {
      await AsyncStorage.setItem(getDraftStorageKey(nextDraft.draftId), JSON.stringify(nextDraft));
    } else {
      const { draftDirectory } = ensureDraftDirectories(nextDraft.draftId);
      persistDraftRenderedImages(nextDraft, draftDirectory);
      nextDraft.summary = buildDraftSummary(nextDraft);
      const file = getDraftFile(nextDraft.draftId);

      if (!file.exists) {
        file.create({ intermediates: true, overwrite: true });
      }

      file.write(JSON.stringify(nextDraft, null, 2));
    }

    await upsertDraftIndex(nextDraft);

    return nextDraft;
  });
  const queueEntry = saveTask.then(() => undefined, () => undefined);
  draftSaveQueues.set(draftId, queueEntry);

  try {
    return await saveTask;
  } finally {
    if (draftSaveQueues.get(draftId) === queueEntry) {
      draftSaveQueues.delete(draftId);
    }
  }
}

/**
 * 读取本地草稿。
 */
async function loadDiyDraftFile(draftId: string) {
  try {
    const raw = IS_WEB
      ? await AsyncStorage.getItem(getDraftStorageKey(draftId))
      : await (async () => {
          const file = getDraftFile(draftId);

          if (!file.exists) {
            return null;
          }

          return file.text();
        })();

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as DiyDraft;

    if (
      !isValidDiyDraftShape(parsed) ||
      parsed.schemaVersion !== DIY_DRAFT_SCHEMA_VERSION
    ) {
      return null;
    }

    const normalizedDraft: DiyDraft = {
      ...parsed,
      assets: parsed.assets,
      pendingCutoutAssetId: parsed.pendingCutoutAssetId,
      pendingCutoutSceneKey: normalizeDiySceneKey(parsed.pendingCutoutSceneKey),
      summary: parsed.summary,
    };

    restorePersistedDraftRenderedImages(normalizedDraft);
    normalizedDraft.summary = buildDraftSummary(normalizedDraft);

    return normalizedDraft;
  } catch {
    return null;
  }
}

/**
 * 读取当前设备草稿索引中的本地草稿。
 */
export async function loadDiyDraft(draftId: string) {
  await ensureCurrentDiyDraftSchema();
  if (!(await isDraftIdInCurrentScope(draftId))) {
    return null;
  }

  return loadDiyDraftFile(draftId);
}

async function isDraftIdInCurrentScope(draftId: string) {
  const scopedDraftItems = await readStoredDiyDraftIndex();
  return scopedDraftItems.some((item) => item.draftId === draftId);
}

/**
 * 创建新的 DIY 草稿并立即保存。
 */
export async function createDiyDraft(params: {
  draftId?: string;
  brandId?: string;
  modelName: string;
  modelId?: string;
  brandName?: string;
  brandLogoUri?: string;
  colorVariants?: DiyDraftColorVariant[];
  activeColorVariantId?: string;
  caseBaseImageUri?: string;
  caseBackImageUri?: string;
  caseMaterialImageUri?: string;
  caseLineImageUri?: string;
  caseRingImageUri?: string;
  caseKnifeImageUri?: string;
  caseKnifeRingImageUri?: string;
  caseMaskImageUri?: string;
  caseModelGlbUri?: string;
  craftMode?: DiyCraftMode;
}) {
  await ensureCurrentDiyDraftSchema();
  if (params.draftId && !(await isDraftIdInCurrentScope(params.draftId))) {
    throw new Error('draftId does not exist in local drafts');
  }

  const draft = createEmptyDraft({
    ...params,
  });
  return saveDiyDraft(draft);
}

/**
 * 按草稿 ID 加载；若不存在则创建新草稿。
 */
export async function loadOrCreateDiyDraft(params: {
  draftId?: string;
  brandId?: string;
  modelName: string;
  modelId?: string;
  brandName?: string;
  brandLogoUri?: string;
  colorVariants?: DiyDraftColorVariant[];
  activeColorVariantId?: string;
  caseBaseImageUri?: string;
  caseBackImageUri?: string;
  caseMaterialImageUri?: string;
  caseLineImageUri?: string;
  caseRingImageUri?: string;
  caseKnifeImageUri?: string;
  caseKnifeRingImageUri?: string;
  caseMaskImageUri?: string;
  caseModelGlbUri?: string;
  craftMode?: DiyCraftMode;
}) {
  if (params.draftId) {
    const existingDraft = await loadDiyDraft(params.draftId);

    if (existingDraft) {
      return refreshDraftModelAssets(existingDraft, params);
    }
  }

  return createDiyDraft({
    ...params,
    draftId: undefined,
  });
}

/**
 * 解析当前会话应当使用的 DIY 草稿。
 * 优先顺序为：显式 draftId -> 当前 activeDraftId -> 按机型新建草稿。
 * 若提供了机型信息，会优先确保当前草稿与该机型一致，避免误用其他草稿。
 */
export async function resolveDiyDraftSession(params: {
  draftId?: string;
  eligibleDraftIds?: readonly string[];
  brandId?: string;
  modelName?: string;
  modelId?: string;
  brandName?: string;
  brandLogoUri?: string;
  colorVariants?: DiyDraftColorVariant[];
  activeColorVariantId?: string;
  caseBaseImageUri?: string;
  caseBackImageUri?: string;
  caseMaterialImageUri?: string;
  caseLineImageUri?: string;
  caseRingImageUri?: string;
  caseKnifeImageUri?: string;
  caseKnifeRingImageUri?: string;
  caseMaskImageUri?: string;
  caseModelGlbUri?: string;
  createIfMissing?: boolean;
  craftMode?: DiyCraftMode;
}) {
  const normalizedModelName = params.modelName?.trim();
  const normalizedModelMatchName = normalizeDeviceModelForMatch(normalizedModelName);
  const normalizedBrandName = params.brandName?.trim() || undefined;
  const normalizedBrandMatchName = normalizeDeviceModelForMatch(normalizedBrandName);
  const eligibleDraftIdSet = params.eligibleDraftIds
    ? new Set(params.eligibleDraftIds)
    : null;
  const isDraftEligible = (draftId: string) => (
    !eligibleDraftIdSet || eligibleDraftIdSet.has(draftId)
  );

  if (params.draftId && isDraftEligible(params.draftId)) {
    const explicitDraft = await loadDiyDraft(params.draftId);

    if (explicitDraft) {
      const nextDraft = await refreshDraftModelAssets(explicitDraft, params);
      await setActiveDiyDraftId(explicitDraft.draftId);
      return nextDraft;
    }
  }

  const activeDraftId = await getActiveDiyDraftId();

  if (activeDraftId && isDraftEligible(activeDraftId)) {
    const activeDraft = await loadDiyDraft(activeDraftId);

    if (activeDraft) {
      const modelMatches =
        !normalizedModelMatchName ||
        normalizeDeviceModelForMatch(activeDraft.product.modelName) === normalizedModelMatchName;
      const brandMatches =
        !normalizedBrandMatchName ||
        normalizeDeviceModelForMatch(activeDraft.product.brandName) === normalizedBrandMatchName;

      if (modelMatches && brandMatches) {
        const nextDraft = await refreshDraftModelAssets(activeDraft, params);
        await setActiveDiyDraftId(activeDraft.draftId);
        return nextDraft;
      }
    } else {
      await clearActiveDiyDraftId();
    }
  } else if (activeDraftId && eligibleDraftIdSet) {
    await clearActiveDiyDraftId();
  }

  const draftIndex = await readDiyDraftIndex();

  if (normalizedModelName) {
    const matchedDraftId = draftIndex.find((item) => {
      if (!isDraftEligible(item.draftId)) {
        return false;
      }

      const modelMatches = normalizeDeviceModelForMatch(item.modelName) === normalizedModelMatchName;
      const brandMatches =
        !normalizedBrandMatchName ||
        normalizeDeviceModelForMatch(item.brandName) === normalizedBrandMatchName;

      return modelMatches && brandMatches;
    })?.draftId;

    if (matchedDraftId) {
      const matchedDraft = await loadDiyDraft(matchedDraftId);

      if (matchedDraft) {
        const nextDraft = await refreshDraftModelAssets(matchedDraft, params);
        await setActiveDiyDraftId(matchedDraft.draftId);
        return nextDraft;
      }
    }

    if (params.createIfMissing !== false) {
      const createdDraft = await createDiyDraft({
        brandId: params.brandId,
        modelName: normalizedModelName,
        modelId: params.modelId,
        brandName: normalizedBrandName,
        brandLogoUri: params.brandLogoUri,
        colorVariants: params.colorVariants,
        activeColorVariantId: params.activeColorVariantId,
        caseBaseImageUri: params.caseBaseImageUri,
        caseBackImageUri: params.caseBackImageUri,
        caseMaterialImageUri: params.caseMaterialImageUri,
        caseLineImageUri: params.caseLineImageUri,
        caseRingImageUri: params.caseRingImageUri,
        caseKnifeImageUri: params.caseKnifeImageUri,
        caseKnifeRingImageUri: params.caseKnifeRingImageUri,
        caseMaskImageUri: params.caseMaskImageUri,
        caseModelGlbUri: params.caseModelGlbUri,
        craftMode: params.craftMode,
      });
      await setActiveDiyDraftId(createdDraft.draftId);
      return createdDraft;
    }

    return null;
  }

  const firstIndexedDraftId = draftIndex.find((item) => isDraftEligible(item.draftId))?.draftId;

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
  const effectChanged =
    (patch.effectKey !== undefined && patch.effectKey !== draft.product.effectKey) ||
    (patch.effectId !== undefined && patch.effectId !== draft.product.effectId) ||
    (patch.effectLabel !== undefined && patch.effectLabel !== draft.product.effectLabel);
  const materialChanged =
    (patch.materialKey !== undefined && patch.materialKey !== draft.product.materialKey) ||
    (patch.materialId !== undefined && patch.materialId !== draft.product.materialId) ||
    (patch.materialLabel !== undefined && patch.materialLabel !== draft.product.materialLabel) ||
    (patch.caseMaterialImageUri !== undefined &&
      patch.caseMaterialImageUri !== draft.product.caseMaterialImageUri) ||
    (patch.materialVariantKey !== undefined &&
      patch.materialVariantKey !== draft.product.materialVariantKey) ||
    (patch.materialVariantLabel !== undefined &&
      patch.materialVariantLabel !== draft.product.materialVariantLabel);
  const shouldInvalidateRenderedPreview =
    (patch.caseBaseImageUri !== undefined && patch.caseBaseImageUri !== draft.product.caseBaseImageUri) ||
    (patch.caseBackImageUri !== undefined && patch.caseBackImageUri !== draft.product.caseBackImageUri) ||
    (patch.caseMaterialImageUri !== undefined &&
      patch.caseMaterialImageUri !== draft.product.caseMaterialImageUri) ||
    (patch.caseMaskImageUri !== undefined && patch.caseMaskImageUri !== draft.product.caseMaskImageUri) ||
    (patch.caseModelGlbUri !== undefined && patch.caseModelGlbUri !== draft.product.caseModelGlbUri) ||
    (patch.effectKey !== undefined && patch.effectKey !== draft.product.effectKey) ||
    (patch.materialKey !== undefined && patch.materialKey !== draft.product.materialKey) ||
    (patch.craftMode !== undefined && patch.craftMode !== draft.product.craftMode) ||
    (patch.materialVariantKey !== undefined &&
      patch.materialVariantKey !== draft.product.materialVariantKey);

  draft.product = nextProduct;

  if (effectChanged) {
    clearDraftMaterialSelection(draft);
    clearDraftEditorContent(draft);
  } else if (materialChanged) {
    clearDraftEditorContent(draft);
  } else if (shouldInvalidateRenderedPreview) {
    clearDraftRenderedImages(draft);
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

  clearDraftEditorContent(draft);
  draft.product.effectKey = undefined;
  draft.product.effectId = undefined;
  draft.product.effectLabel = undefined;
  draft.product.effectPrice = undefined;
  clearDraftMaterialSelection(draft);

  return saveDiyDraft(draft);
}

/**
 * 切换草稿工艺模式，并重置当前设计内容。
 */
export async function updateDraftCraftMode(draftId: string, craftMode: DiyCraftMode) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  if (draft.product.craftMode === craftMode) {
    return draft;
  }

  draft.product.craftMode = craftMode;
  draft.scenes.background.elements = [];
  draft.scenes.background.backgroundOpacity = 1;
  draft.scenes.foreground.elements = [];
  draft.scenes.foreground.backgroundOpacity =
    craftMode === 'dual' ? DIY_DEFAULT_DUAL_BACKGROUND_OPACITY : 1;
  draft.assets = [];
  clearDraftRenderedImages(draft);
  draft.pendingCutoutAssetId = undefined;
  draft.pendingCutoutSceneKey = undefined;
  draft.activeScene = craftMode === 'dual' ? 'background' : 'foreground';
  draft.status = 'editing';
  resetDraftAssetsDirectory(draftId);

  return saveDiyDraft(draft);
}

/**
 * 切换当前工作区的手机型号，并清空已有选择与编辑数据。
 * 该操作会保留原草稿 ID，使顶部 tab 仍然是同一个工作区。
 */
export async function replaceDraftDevice(
  draftId: string,
  params: {
    brandId?: string;
    brandLogoUri?: string;
    colorVariants?: DiyDraftColorVariant[];
    activeColorVariantId?: string;
    caseBaseImageUri?: string;
    caseBackImageUri?: string;
    caseMaterialImageUri?: string;
    caseLineImageUri?: string;
    caseRingImageUri?: string;
    caseKnifeImageUri?: string;
    caseKnifeRingImageUri?: string;
    caseMaskImageUri?: string;
    caseModelGlbUri?: string;
    modelId?: string;
    modelName: string;
    brandName?: string;
  }
) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  draft.product.brandId = params.brandId;
  draft.product.brandName = params.brandName;
  draft.product.brandLogoUri = params.brandLogoUri;
  draft.product.modelId = params.modelId;
  draft.product.modelName = params.modelName;
  draft.product.colorVariants = params.colorVariants;
  draft.product.activeColorVariantId = params.activeColorVariantId;
  draft.product.caseBaseImageUri = params.caseBaseImageUri;
  draft.product.caseBackImageUri = params.caseBackImageUri;
  draft.product.caseMaterialImageUri = params.caseMaterialImageUri;
  draft.product.caseLineImageUri = params.caseLineImageUri;
  draft.product.caseRingImageUri = params.caseRingImageUri;
  draft.product.caseKnifeImageUri = params.caseKnifeImageUri;
  draft.product.caseKnifeRingImageUri = params.caseKnifeRingImageUri;
  draft.product.caseMaskImageUri = params.caseMaskImageUri;
  draft.product.caseModelGlbUri = params.caseModelGlbUri;
  draft.product.effectKey = undefined;
  draft.product.effectId = undefined;
  draft.product.effectLabel = undefined;
  draft.product.effectPrice = undefined;
  draft.product.materialKey = undefined;
  draft.product.materialId = undefined;
  draft.product.materialLabel = undefined;
  draft.product.materialCasePrice = undefined;
  draft.product.materialRingPrice = undefined;
  draft.product.materialPrice = undefined;
  draft.product.materialVariantKey = undefined;
  draft.product.materialVariantLabel = undefined;
  draft.product.caseMaterialImageUri = undefined;
  draft.scenes.background.elements = [];
  draft.scenes.background.backgroundOpacity = 1;
  draft.scenes.foreground.elements = [];
  draft.scenes.foreground.backgroundOpacity =
    draft.product.craftMode === 'dual' ? DIY_DEFAULT_DUAL_BACKGROUND_OPACITY : 1;
  draft.assets = [];
  clearDraftRenderedImages(draft);
  draft.pendingCutoutAssetId = undefined;
  draft.pendingCutoutSceneKey = undefined;
  draft.activeScene = draft.product.craftMode === 'dual' ? 'background' : 'foreground';
  draft.status = 'editing';
  resetDraftAssetsDirectory(draftId);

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

  // Keep the repository as the final boundary for concurrent imports.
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

  draft.assets.unshift(savedAsset);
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

const readUnknownString = readRemoteString;
const readUnknownNumber = readRemoteNumber;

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

function toRemoteDeleteId(remoteId?: string) {
  if (!remoteId || !/^\d+$/.test(remoteId)) {
    return undefined;
  }

  const numeric = Number(remoteId);
  return Number.isSafeInteger(numeric) ? numeric : remoteId;
}

function getAssetFileNameFromUri(uri: string) {
  const normalized = uri.split('?')[0]?.split('#')[0] ?? uri;
  const tokens = normalized.split('/').filter(Boolean);
  const tail = tokens[tokens.length - 1];

  if (!tail) {
    return `cutout_${Date.now()}.png`;
  }

  return tail;
}

function buildCutoutUploadFileName(fileName?: string) {
  const sourceName = fileName?.trim() || `cutout_${Date.now()}.jpg`;
  const strippedName = sourceName.replace(/\.[a-zA-Z0-9]+$/, '');
  return `${strippedName}.jpg`;
}

async function getLocalFileSize(uri: string) {
  return (await readFileBytes(uri)).length;
}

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

async function prepareCutoutAssetForUpload(asset: DiyDraftAsset) {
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

async function uploadCutoutAssetToRemote(asset: DiyDraftAsset) {
  if (!getAccessToken()) {
    throw new Error('请先登录后再使用抠图。');
  }

  try {
    // 抠图服务对上传体积和分辨率敏感，先在本地压到约束范围内。
    const uploadAsset = await prepareCutoutAssetForUpload(asset);
    const formData = new FormData();
    formData.append(
      'file',
      await createMultipartFilePart({
        uri: uploadAsset.uri,
        fileName: uploadAsset.fileName,
        mimeType: uploadAsset.mimeType,
      })
    );

    const result = await userCutoutApi.saveByFile(formData, {
      // 非 10000 的业务错误需要留在精调页的抠图失败态展示服务端 msg。
      allowBusinessError: true,
      skipAuthRefresh: true,
    });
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
  }
}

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

  const savedDraft = await saveDiyDraft(draft);

  return {
    draft: savedDraft,
    asset: cutoutAsset,
    elementId: sourceElement.id,
  };
}

async function deleteRemoteCutoutAsset(remoteId?: string) {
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
  const uploadedAsset = await uploadCutoutAssetToRemote(localSavedAsset);
  const remoteUri = uploadedAsset.remoteUri;

  if (!remoteUri) {
    throw new Error('抠图失败，请稍后重试。');
  }

  const savedAsset = await persistRemoteCutoutAsset({
    draftId: params.draftId,
    remoteId: uploadedAsset.remoteId,
    remoteUri,
    fileName: params.name || uploadedAsset.fileName,
    width: uploadedAsset.width,
    height: uploadedAsset.height,
    derivedFromAssetId: params.derivedFromAssetId,
  });
  deleteFileIfExists(localSavedAsset.uri);

  draft.assets = [savedAsset, ...draft.assets.filter((item) => item.id !== savedAsset.id)];
  draft.pendingCutoutAssetId = savedAsset.id;
  draft.pendingCutoutSceneKey = params.scene;
  draft.activeScene = params.scene;
  clearDraftRenderedImages(draft);
  draft.status = 'editing';
  draft.updatedAt = createNowIsoString();

  const savedDraft = await saveDiyDraft(draft);

  return {
    draft: savedDraft,
    asset: savedAsset,
  };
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

  const targetSceneKey = normalizeDiySceneKey(draft.pendingCutoutSceneKey) ?? draft.activeScene;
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

  draft.assets = draft.assets.filter((item) => item.id !== params.assetId);
  draft.scenes.background.elements = draft.scenes.background.elements.filter((item) => {
    return item.type === 'text' || item.type === 'sticker' || item.assetId !== params.assetId;
  });
  draft.scenes.foreground.elements = draft.scenes.foreground.elements.filter((item) => {
    return item.type === 'text' || item.type === 'sticker' || item.assetId !== params.assetId;
  });

  if (draft.pendingCutoutAssetId === params.assetId) {
    draft.pendingCutoutAssetId = undefined;
    draft.pendingCutoutSceneKey = undefined;
  }

  clearDraftRenderedImages(draft);
  draft.status = 'editing';
  draft.updatedAt = createNowIsoString();

  if (!IS_WEB && targetAsset.uri) {
    try {
      deleteFileIfExists(targetAsset.uri);
    } catch (error) {
      console.warn('[diy-editor] failed to delete local draft asset file', error);
    }
  }

  if (targetAsset.kind === 'cutout-result') {
    await deleteRemoteCutoutAsset(targetAsset.remoteId);
  }

  return saveDiyDraft(draft);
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
    const result = await userCutoutApi.findAllBySearch(
      {
        pageNum: 1,
        pageSize: 200,
      },
      {
        skipAuthRefresh: true,
      }
    );
    const payload = unwrapApiResult<unknown>(result, {
      allowEmpty: true,
      fallbackMessage: '加载抠图库失败。',
    });
    const remoteItems = parseRemoteCutoutItems(payload);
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
