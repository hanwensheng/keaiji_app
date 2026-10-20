/**
 * 草稿持久化实现：管理 JSON、索引、激活 ID、结构版本与串行保存队列。
 * 图片、抠图和产品会话调用本模块；本模块不反向依赖这些业务流程。
 */
import type {
  DiyDraftIndexItem,
  DiyDraft,
  DiyStoredDraft,
  DiySceneKey,
  DiyDraftColorVariant,
  DiyCraftMode,
} from '../document/types';
import { fromDiyDocument, toDiyDocument } from '../document/mapping';
import { normalizeDiyTextScale } from '../document/queries';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DIY_DRAFT_INDEX_STORAGE_KEY,
  DIY_DRAFT_SCHEMA_STORAGE_KEY,
  DIY_DRAFT_SCHEMA_VERSION,
  DIY_ACTIVE_DRAFT_STORAGE_KEY,
  DIY_DRAFT_ROOT_DIR,
} from '../document/constants';
import {
  createNowIsoString,
  createDiyId,
  cloneDraft,
  buildDraftSummary,
  createEmptyDraft,
} from '../document/queries';
import { IS_WEB, deleteDirectoryIfExists } from '@/utils/file-system';
import {
  deleteDraftDirectory,
  ensureDraftDirectories,
  resolveAssetExtension,
  copyDraftFileToDirectory,
  getDraftRootDirectory,
  getDraftStorageKey,
  getDraftFile,
} from './files';
import { persistDraftRenderedImages, restorePersistedDraftRenderedImages } from './rendered-images';

/**
 * 同一草稿的保存必须串行，避免自动保存的旧快照晚于新快照写回文件。
 */
const draftSaveQueues = new Map<string, Promise<unknown>>();

/** 清空全部草稿时递增；已排队任务在执行前发现代次变化就放弃落盘。 */
let draftStorageGeneration = 0;

/** 删除/全量清空记录的 ID，防止旧页面再次提交同一草稿快照。失败删除仍可重试。 */
const clearedDraftIds = new Set<string>();
const draftDeleteTasks = new Map<string, Promise<void>>();
// 多草稿共用一份索引，必须将读改写整体排队，不能只串行 setItem。
let draftIndexQueue: Promise<void> = Promise.resolve();

/** 共享初始化任务，避免多个入口同时读写结构版本。失败后允许重试。 */
let draftSchemaReadyTask: Promise<void> | null = null;

/** 容忍空值与损坏索引，仅保留带草稿 ID 的条目；完整草稿校验在读取 JSON 时进行。 */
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
 * 初始化当前草稿结构版本，不迁移或删除旧 v2 草稿。
 * 初始化任务共享同一个 Promise；失败后清空任务，允许下一次读取重试。
 */
async function ensureCurrentDiyDraftSchema() {
  if (!draftSchemaReadyTask) {
    draftSchemaReadyTask = (async () => {
      const storedVersion = await AsyncStorage.getItem(DIY_DRAFT_SCHEMA_STORAGE_KEY);

      // v3 使用独立 key/目录；首次初始化只写入版本，不清理旧 v2 数据。
      if (storedVersion !== String(DIY_DRAFT_SCHEMA_VERSION)) {
        await AsyncStorage.setItem(
          DIY_DRAFT_SCHEMA_STORAGE_KEY,
          String(DIY_DRAFT_SCHEMA_VERSION)
        );
      }
    })().catch((error) => {
      draftSchemaReadyTask = null;
      throw error;
    });
  }

  return draftSchemaReadyTask;
}

/**
 * 判断草稿 JSON 是否符合当前项目要求的最小结构。
 */
function isValidDiyDraftShape(parsed?: DiyStoredDraft | null): parsed is DiyStoredDraft {
  return Boolean(
    parsed?.draftId &&
      parsed.product?.craftMode &&
      parsed.scenes?.background &&
      parsed.scenes?.foreground &&
      Array.isArray(parsed.assets) &&
      !parsed.assets.some((item) => !item?.id || !item.kind)
  );
}

/** 仅接受双场景的合法键，历史/损坏的待确认场景值按未指定处理。 */
function normalizeDiySceneKey(value?: string): DiySceneKey | undefined {
  return value === 'background' || value === 'foreground' ? value : undefined;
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
    // 队首先重读，避免规范化旧索引覆盖另一草稿刚完成的保存。
    await updateDiyDraftIndex((items) => items.filter((item, index) =>
      items.findIndex((candidate) => candidate.draftId === item.draftId) === index));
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
export function deleteDiyDraft(draftId: string) {
  const existing = draftDeleteTasks.get(draftId);
  if (existing) return existing;
  // 在第一个 await 前封锁写入；已启动 native/Web 写入无法取消，等待尾任务再删。
  clearedDraftIds.add(draftId);
  const pendingSave = draftSaveQueues.get(draftId);
  const task = (async () => {
    await pendingSave?.catch(() => undefined);
    // 另一草稿的索引写入可能已过滤此 ID；仍须清理其当前 v3 文件，不能靠索引跳过。
    await deleteDraftDirectory(draftId);
    await updateDiyDraftIndex((items) => items.filter((item) => item.draftId !== draftId));
    const activeDraftId = await getActiveDiyDraftId();
    if (activeDraftId === draftId) {
      const nextItems = await readStoredDiyDraftIndex();
      if (nextItems[0]?.draftId) await setActiveDiyDraftId(nextItems[0].draftId);
      else await clearActiveDiyDraftId();
    }
  })();
  draftDeleteTasks.set(draftId, task);
  void task.finally(() => {
    if (draftDeleteTasks.get(draftId) === task) draftDeleteTasks.delete(draftId);
  }).catch(() => undefined);
  return task;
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
    // 预览必须归新草稿所有；复制失败宁可回退原图，不能引用源草稿的派生文件。
    const copiedPreviewUri = asset.previewUri ? copyDraftFileToDirectory({
      sourceUri: asset.previewUri,
      directory: assetsDirectory,
      fileName: `${nextAssetId}_preview.png`,
    }) : undefined;

    return {
      ...asset,
      id: nextAssetId,
      fileName: nextFileName,
      previewUri: assetsDirectory && copiedPreviewUri?.startsWith(assetsDirectory.uri + '/')
        ? copiedPreviewUri : undefined,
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
  if (nextDraft.exports.renderedPreviewUri) {
    const previewExtension = resolveAssetExtension({ uri: nextDraft.exports.renderedPreviewUri });
    nextDraft.exports.renderedPreviewUri =
      copyDraftFileToDirectory({
        sourceUri: nextDraft.exports.renderedPreviewUri,
        directory: draftDirectory,
        fileName: `rendered_preview${previewExtension}`,
      }) ?? nextDraft.exports.renderedPreviewUri;
  }
  if (nextDraft.exports.printImg1Uri) {
    nextDraft.exports.printImg1Uri =
      copyDraftFileToDirectory({
        sourceUri: nextDraft.exports.printImg1Uri,
        directory: draftDirectory,
        fileName: `print_img_1${resolveAssetExtension({ uri: nextDraft.exports.printImg1Uri })}`,
      }) ?? nextDraft.exports.printImg1Uri;
  }
  if (nextDraft.exports.printImg2Uri) {
    nextDraft.exports.printImg2Uri =
      copyDraftFileToDirectory({
        sourceUri: nextDraft.exports.printImg2Uri,
        directory: draftDirectory,
        fileName: `print_img_2${resolveAssetExtension({ uri: nextDraft.exports.printImg2Uri })}`,
      }) ?? nextDraft.exports.printImg2Uri;
  }
  for (const key of ['previewBackgroundTextureUri', 'previewForegroundTextureUri'] as const) {
    const uri = nextDraft.exports[key];
    if (uri) {
      // 副本独立持有展示纹理，删除原草稿不影响副本预览。
      nextDraft.exports[key] = copyDraftFileToDirectory({
        sourceUri: uri, directory: draftDirectory,
        fileName: `${key}${resolveAssetExtension({ uri })}`,
      }) ?? uri;
    }
  }
  nextDraft.exports.printExportVersion = undefined;
  nextDraft.exports.previewExportVersion = undefined;
  nextDraft.exports.uploadedImages = undefined;
  return saveDiyDraft(nextDraft);
}

/**
 * 写回草稿索引。
 */
function updateDiyDraftIndex(update: (items: DiyDraftIndexItem[]) => DiyDraftIndexItem[]) {
  const generation = draftStorageGeneration;
  const task = draftIndexQueue.then(async () => {
    if (generation !== draftStorageGeneration) return;
    const items = await readStoredDiyDraftIndex();
    if (generation !== draftStorageGeneration) return;
    const nextItems = update(items).filter((item) => !clearedDraftIds.has(item.draftId));
    await AsyncStorage.setItem(DIY_DRAFT_INDEX_STORAGE_KEY, JSON.stringify(nextItems));
  });
  draftIndexQueue = task.catch(() => undefined);
  return task;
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
  await draftIndexQueue;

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
  await ensureCurrentDiyDraftSchema();
  await updateDiyDraftIndex((items) => {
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

    return nextItems;
  });
}

/** 仅在同草稿写队列内部调用。 */
async function persistDiyDraftSnapshot(draft: DiyDraft) {
  const nextDraft = cloneDraft(draft);
  nextDraft.schemaVersion = DIY_DRAFT_SCHEMA_VERSION;
  nextDraft.updatedAt = nextDraft.updatedAt || createNowIsoString();
  nextDraft.summary = buildDraftSummary(nextDraft);

  // 领域文档始终嵌套，只有写 JSON 时展平；不升级 schema、不搬迁已有 v3 文件。
  // 返回值和索引继续由同一份 nextDraft 派生，避免把存储 DTO 回填到编辑状态。
  if (IS_WEB) {
    await AsyncStorage.setItem(getDraftStorageKey(nextDraft.draftId), JSON.stringify(fromDiyDocument(nextDraft)));
  } else {
    const { draftDirectory } = ensureDraftDirectories(nextDraft.draftId);
    persistDraftRenderedImages(nextDraft, draftDirectory);
    nextDraft.summary = buildDraftSummary(nextDraft);
    const file = getDraftFile(nextDraft.draftId);

    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }

    file.write(JSON.stringify(fromDiyDocument(nextDraft), null, 2));
  }

  await upsertDraftIndex(nextDraft);

  return nextDraft;
}

/** 在同一写队列内重读并修改，上传晚到结果不能覆盖新设计或复活已删除草稿。 */
export async function updatePersistedDiyDraft(draftId: string,
  update: (latest: DiyDraft) => Promise<DiyDraft | null>) {
  const generation = draftStorageGeneration;
  const previous = draftSaveQueues.get(draftId) ?? Promise.resolve();
  const task = previous.catch(() => undefined).then(async () => {
    if (generation !== draftStorageGeneration || clearedDraftIds.has(draftId)) return null;
    const latest = await loadDiyDraftFile(draftId);
    if (!latest) return null;
    const next = await update(latest);
    if (!next || next.draftId !== draftId || generation !== draftStorageGeneration || clearedDraftIds.has(draftId)) return null;
    return persistDiyDraftSnapshot(next);
  });
  const entry = task.then(() => undefined, () => undefined);
  draftSaveQueues.set(draftId, entry);
  try { return await task; }
  finally { if (draftSaveQueues.get(draftId) === entry) draftSaveQueues.delete(draftId); }
}

/**
 * 同一草稿串行保存：克隆 → 持久化导出图 → 写 JSON → 更新索引。
 * 上次保存失败不阻断下一次；返回保存后的克隆，不原位改变调用方对象。
 * 不提供跨草稿事务，也不与页面截图/提交锁合并。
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

    return persistDiyDraftSnapshot(draft);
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

/** 素材失败清理直接检查 JSON，不依赖可能写入失败的摘要索引；读取失败必须向上传递。 */
export async function readPersistedDraftAssets(draftId: string): Promise<DiyDraft['assets']> {
  const raw = IS_WEB
    ? await AsyncStorage.getItem(getDraftStorageKey(draftId))
    : await (async () => {
        const file = getDraftFile(draftId);
        return file.exists ? file.text() : null;
      })();
  if (!raw) return [];
  const parsed = JSON.parse(raw) as DiyStoredDraft;
  if (!isValidDiyDraftShape(parsed) || parsed.schemaVersion !== DIY_DRAFT_SCHEMA_VERSION) {
    throw new Error('无法确认草稿素材引用，保留文件');
  }
  return parsed.assets;
}

/** 读取本地草稿，恢复当前沙盒文件地址。 */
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

    const parsed = JSON.parse(raw) as DiyStoredDraft;

    if (
      !isValidDiyDraftShape(parsed) ||
      parsed.schemaVersion !== DIY_DRAFT_SCHEMA_VERSION
    ) {
      return null;
    }

    // 已有 v3 JSON 保持原样可读；进领域前一次性收口到 exports。
    const normalizedDraft: DiyDraft = {
      ...toDiyDocument(parsed),
      assets: parsed.assets,
      pendingCutoutAssetId: parsed.pendingCutoutAssetId,
      pendingCutoutSceneKey: normalizeDiySceneKey(parsed.pendingCutoutSceneKey),
      summary: parsed.summary,
    };

    normalizeDiyTextScale(normalizedDraft);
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
