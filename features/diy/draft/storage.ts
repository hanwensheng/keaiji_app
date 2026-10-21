/**
 * 草稿持久化实现：管理 JSON、索引、激活 ID、结构版本与串行保存队列。
 * 图片、抠图和产品会话调用本模块；本模块不反向依赖这些业务流程。
 */
import { reclaimDiyDraftAssets, releasePreparedDiyAsset } from './asset-reclamation';
import { acquireDiyExportAssetLease } from '../export/asset-lease';
import type {
  DiyDraftIndexItem,
  DiyDraft,
  DiyStoredDraft,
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

/** 索引与激活状态原子保存；正文/素材仍按全局唯一草稿 ID 存放。 */
const ACCOUNT_DRAFTS_KEY = '@keaiji/diy-v3/accounts';
type DraftScopeData = { index: DiyDraftIndexItem[]; activeDraftId: string | null };
type AccountDrafts = { scopes: Record<string, DraftScopeData>; legacyOwner?: string };
let accountDraftsTask: Promise<AccountDrafts> | null = null;
let currentDraftScope = 'guest';
let switchingScope = false;
let scopeQueue: Promise<unknown> = Promise.resolve();
const newDraftSessions = new Map<string, number>();
const removedDraftScopes = new Map<string, string>();
let scopeRequest = 0;
const scopeListeners = new Set<() => void>();
let pendingGuestDraftId: string | undefined;

export const getDiyDraftSessionVersion = () => draftStorageGeneration;
export const subscribeToDiyDraftSession = (listener: () => void) => {
  scopeListeners.add(listener);
  return () => { scopeListeners.delete(listener); };
};
export function prepareGuestDiyLogin(draftId?: string) {
  pendingGuestDraftId = currentDraftScope === 'guest' ? draftId : undefined;
}
export function cancelGuestDiyLogin() { pendingGuestDraftId = undefined; }
export function suspendDiyDraftSession() {
  scopeRequest += 1;
  switchingScope = true;
  draftStorageGeneration += 1;
  scopeListeners.forEach(listener => listener());
}

function readAccountDrafts() {
  if (!accountDraftsTask) {
    accountDraftsTask = (async () => {
      const raw = await AsyncStorage.getItem(ACCOUNT_DRAFTS_KEY);
      if (!raw) return { scopes: {} } as AccountDrafts;
      const parsed = JSON.parse(raw) as AccountDrafts;
      if (!parsed.scopes || typeof parsed.scopes !== 'object') throw new Error('草稿账号索引损坏，请保留数据后重试');
      return parsed;
    })().catch(error => { accountDraftsTask = null; throw error; });
  }
  return accountDraftsTask;
}
function scopeData(data: AccountDrafts, scope = currentDraftScope): DraftScopeData {
  return data.scopes[scope] ?? { index: [], activeDraftId: null };
}
async function writeAccountDrafts(data: AccountDrafts) {
  await AsyncStorage.setItem(ACCOUNT_DRAFTS_KEY, JSON.stringify(data));
  accountDraftsTask = Promise.resolve(data);
}

/** 首先封锁旧任务，再等待已开始的写盘，最后一次性切换归属。失败保持封锁，可重试。 */
export function switchDiyDraftAccount(userId?: string, options?: { adoptGuest?: boolean }) {
  const target = userId ? 'user-' + encodeURIComponent(userId) : 'guest';
  const request = ++scopeRequest;
  switchingScope = true;
  draftStorageGeneration += 1;
  scopeListeners.forEach(listener => listener());
  const task = scopeQueue.catch(() => undefined).then(async () => {
    await Promise.all([...draftSaveQueues.values()].map(task => task.catch(() => undefined)));
    await draftIndexQueue;
    const data = await readAccountDrafts();
    const next: AccountDrafts = JSON.parse(JSON.stringify(data));
    const destination = scopeData(next, target);
    next.scopes[target] = destination;
    if (userId && !next.legacyOwner) {
      const raw = await AsyncStorage.getItem(DIY_DRAFT_INDEX_STORAGE_KEY);
      if (raw && !Array.isArray(JSON.parse(raw))) throw new Error('旧草稿索引损坏，请保留数据后重试');
      const legacy = parseStoredDiyDraftIndex(raw);
      destination.index = [...destination.index, ...legacy.filter(item =>
        !Object.values(next.scopes).some(scope => scope.index.some(existing => existing.draftId === item.draftId)))];
      destination.activeDraftId ??= await AsyncStorage.getItem(DIY_ACTIVE_DRAFT_STORAGE_KEY);
      next.legacyOwner = target;
    }
    const guest = scopeData(next, 'guest');
    const transferId = options?.adoptGuest ? pendingGuestDraftId : undefined;
    const transfer = guest.index.find(item => item.draftId === transferId);
    if (userId && transfer) {
      destination.index = [...destination.index.filter(item => item.draftId !== transfer.draftId), transfer];
      destination.activeDraftId = transfer.draftId;
      next.scopes.guest = { index: guest.index.filter(item => item.draftId !== transfer.draftId),
        activeDraftId: guest.activeDraftId === transfer.draftId ? null : guest.activeDraftId };
    }
    await writeAccountDrafts(next);
    currentDraftScope = target;
    newDraftSessions.clear();
    if (userId || !options?.adoptGuest) pendingGuestDraftId = undefined;
    if (next.legacyOwner) await AsyncStorage.multiRemove([DIY_DRAFT_INDEX_STORAGE_KEY, DIY_ACTIVE_DRAFT_STORAGE_KEY]).catch(() => undefined);
    switchingScope = request !== scopeRequest;
    if (request === scopeRequest) draftStorageGeneration += 1;
    scopeListeners.forEach(listener => listener());
  });
  scopeQueue = task;
  return task;
}

export function isDiyDraftSessionReady() { return !switchingScope; }

async function canWriteDraft(draft: DiyDraft) {
  return !switchingScope && !draftDeleteTasks.has(draft.draftId) && draft.storageSession === draftStorageGeneration &&
    (newDraftSessions.get(draft.draftId) === draftStorageGeneration || await isDraftIdInCurrentScope(draft.draftId));
}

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
 * 仅返回当前账号的索引；未认领的设备级旧索引不对游客展示。
 */
async function readStoredDiyDraftIndex() {
  const generation = draftStorageGeneration;
  if (switchingScope) return [];
  const data = await readAccountDrafts();
  return generation === draftStorageGeneration && !switchingScope ? scopeData(data).index : [];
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

/**
 * 读取当前设备草稿索引。
 * 索引本身已经包含首页展示所需字段，这里不再逐个解析完整草稿文件，
 * 避免草稿数量和图片数据量直接阻塞首页与保存链路。
 */
export async function readDiyDraftIndex() {
  const generation = draftStorageGeneration;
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

  return generation === draftStorageGeneration && !switchingScope ? nextItems : [];
}

/**
 * 删除指定草稿，并同步清理索引和当前激活态。
 */
export function deleteDiyDraft(draftId: string) {
  if (switchingScope) return Promise.resolve();
  const generation = draftStorageGeneration;
  const existing = draftDeleteTasks.get(draftId);
  if (existing) return existing;
  // 在第一个 await 前封锁写入；已启动 native/Web 写入无法取消，等待尾任务再删。
  const pendingSave = draftSaveQueues.get(draftId);
  const task = (async () => {
    if (!(await isDraftIdInCurrentScope(draftId)) || generation !== draftStorageGeneration) return;
    clearedDraftIds.add(draftId);
    removedDraftScopes.set(draftId, currentDraftScope);
    await pendingSave?.catch(() => undefined);
    if (generation !== draftStorageGeneration) return;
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

  if (!sourceDraft || !(await canWriteDraft(sourceDraft))) {
    return null;
  }

  const now = createNowIsoString();
  const nextDraftId = createDiyId('draft');
  const nextDraft = cloneDraft(sourceDraft);
  const { draftDirectory, assetsDirectory } = ensureDraftDirectories(nextDraftId);
  const assetIdMap = new Map<string, string>();

  newDraftSessions.set(nextDraftId, draftStorageGeneration);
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
    const data = await readAccountDrafts();
    if (generation !== draftStorageGeneration || switchingScope) return;
    await writeAccountDrafts({ ...data, scopes: { ...data.scopes,
      [currentDraftScope]: { ...scopeData(data), index: nextItems } } });
  });
  draftIndexQueue = task.catch(() => undefined);
  return task;
}

/**
 * 读取当前激活中的 DIY 草稿 ID。
 */
export async function getActiveDiyDraftId() {
  const generation = draftStorageGeneration;
  if (switchingScope) return null;
  const data = await readAccountDrafts();
  return generation === draftStorageGeneration && !switchingScope ? scopeData(data).activeDraftId : null;
}

export async function setActiveDiyDraftId(draftId: string) {
  await updateActiveDiyDraftId(draftId);
  return draftId;
}
export async function clearActiveDiyDraftId() { await updateActiveDiyDraftId(null); }
function updateActiveDiyDraftId(draftId: string | null) {
  const generation = draftStorageGeneration;
  const task = draftIndexQueue.then(async () => {
    const data = await readAccountDrafts();
    if (switchingScope || generation !== draftStorageGeneration) return;
    const current = scopeData(data);
    if (draftId && !current.index.some(item => item.draftId === draftId)) return;
    await writeAccountDrafts({ ...data, scopes: { ...data.scopes,
      [currentDraftScope]: { ...current, activeDraftId: draftId } } });
  });
  draftIndexQueue = task.catch(() => undefined);
  return task;
}

/** 注销只删除当前账号；退出登录不调用此函数。 */
export async function clearCurrentAccountDiyDrafts() {
  const ids = (await readStoredDiyDraftIndex()).map(item => item.draftId);
  for (const id of ids) await deleteDiyDraft(id);
  await clearActiveDiyDraftId();
}

/**
 * 清除当前设备上的全部 DIY 草稿。
 * 账号注销时必须等待已排队的保存结束，并阻止旧编辑器回调在清理后写回草稿。
 */
export async function clearAllDiyDrafts() {
  const cleanupGeneration = draftStorageGeneration + 1;
  draftStorageGeneration = cleanupGeneration;

  const indexedDraftIds = Object.values((await readAccountDrafts()).scopes).flatMap(scope => scope.index.map(item => item.draftId));
  indexedDraftIds.forEach((draftId) => { clearedDraftIds.add(draftId); removedDraftScopes.set(draftId, currentDraftScope); });
  draftSaveQueues.forEach((_task, draftId) => clearedDraftIds.add(draftId));

  const pendingSaves = [...draftSaveQueues.values()];
  if (pendingSaves.length > 0) {
    await Promise.all(pendingSaves.map((task) => task.catch(() => undefined)));
  }
  await draftIndexQueue;

  const storageKeys = await AsyncStorage.getAllKeys();
  const draftKeys = storageKeys.filter(
    (key) =>
      key === ACCOUNT_DRAFTS_KEY ||
      key === DIY_ACTIVE_DRAFT_STORAGE_KEY ||
      key === DIY_DRAFT_INDEX_STORAGE_KEY ||
      key.startsWith(`${DIY_DRAFT_ROOT_DIR}:`)
  );

  if (draftKeys.length > 0) {
    await AsyncStorage.multiRemove(draftKeys);
  }

  accountDraftsTask = null;
  newDraftSessions.clear();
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
  // 无独立素材库；仅保留双场景中实际使用的素材，最后一个引用移除后才可回收。
  const assetIds = new Set([...nextDraft.scenes.background.elements, ...nextDraft.scenes.foreground.elements]
    .flatMap(element => element.type === 'image' || element.type === 'cutout' ? [element.assetId] : []));
  nextDraft.assets = nextDraft.assets.filter(asset => assetIds.has(asset.id));
  nextDraft.schemaVersion = DIY_DRAFT_SCHEMA_VERSION;
  nextDraft.updatedAt = nextDraft.updatedAt || createNowIsoString();
  nextDraft.summary = buildDraftSummary(nextDraft);

  // 领域文档始终嵌套，只有写 JSON 时展平；不升级 schema、不搬迁已有 v3 文件。
  // 返回值和索引继续由同一份 nextDraft 派生，避免把存储 DTO 回填到编辑状态。
  if (IS_WEB) {
    await AsyncStorage.setItem(getDraftStorageKey(nextDraft.draftId), JSON.stringify(fromDiyDocument(nextDraft)));
  } else {
    const { draftDirectory } = ensureDraftDirectories(nextDraft.draftId);
    const rollbackRenderedImages = persistDraftRenderedImages(nextDraft, draftDirectory);
    try {
      nextDraft.summary = buildDraftSummary(nextDraft);
      const file = getDraftFile(nextDraft.draftId);
      if (!file.exists) file.create({ intermediates: true, overwrite: true });
      file.write(JSON.stringify(fromDiyDocument(nextDraft), null, 2));
    } catch (error) {
      rollbackRenderedImages?.();
      throw error;
    }
  }

  // JSON 是文件引用真值；索引失败也不能删除仍在 JSON 中使用的文件。
  draft.assets.forEach(asset => releasePreparedDiyAsset(asset.id));
  reclaimDiyDraftAssets(nextDraft.draftId, nextDraft);
  await upsertDraftIndex(nextDraft);

  return nextDraft;
}

/** 在同一写队列内重读并修改，供产品会话/上传等读改写流程复用。
 * update 只修改传入文档；不得再次调用本草稿的公开读写 API，以免等待自身队列。 */
export async function updatePersistedDiyDraft(draftId: string,
  update: (latest: DiyDraft) => Promise<DiyDraft | null>, options?: { skipUnchanged?: boolean }) {
  const generation = draftStorageGeneration;
  const previous = draftSaveQueues.get(draftId) ?? Promise.resolve();
  const task = previous.catch(() => undefined).then(async () => {
    if (generation !== draftStorageGeneration || clearedDraftIds.has(draftId)) return null;
    if (!(await isDraftIdInCurrentScope(draftId))) return null;
    const latest = await loadDiyDraftFile(draftId);
    if (!latest) return null;
    // 仅目录补齐/工艺选择等低频幂等操作启用，避免无变化刷新也重写文件和索引。
    const before = options?.skipUnchanged ? JSON.stringify(latest) : undefined;
    const next = await update(latest);
    if (!next || next.draftId !== draftId || generation !== draftStorageGeneration || clearedDraftIds.has(draftId)) return null;
    if (!(await canWriteDraft(next)) || generation !== draftStorageGeneration || clearedDraftIds.has(draftId) || draftDeleteTasks.has(draftId)) return null;
    if (before !== undefined && JSON.stringify(next) === before) return next;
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
  // 固定调用时的输入；排队期间调用方仍可继续修改自己的对象。
  // 到队首才克隆会把尚未请求保存的修改混入本次落盘。
  draft = cloneDraft(draft);
  const draftId = draft.draftId;
  const saveGeneration = draftStorageGeneration;

  if (clearedDraftIds.has(draftId)) {
    return cloneDraft(draft);
  }

  const releaseAssets = acquireDiyExportAssetLease(draft.assets.flatMap(asset => [asset.uri, asset.previewUri]));
  const previousSave = draftSaveQueues.get(draftId) ?? Promise.resolve();
  const saveTask = previousSave.catch(() => undefined).then(async () => {
    // 账号注销清理后，旧页面/定时器的草稿快照不得重新落盘。
    if (saveGeneration !== draftStorageGeneration || clearedDraftIds.has(draftId)) {
      return cloneDraft(draft);
    }

    if (!(await canWriteDraft(draft)) || saveGeneration !== draftStorageGeneration || clearedDraftIds.has(draftId) || draftDeleteTasks.has(draftId)) return cloneDraft(draft);
    return persistDiyDraftSnapshot(draft);
  });
  const queueEntry = saveTask.then(() => undefined, () => undefined);
  draftSaveQueues.set(draftId, queueEntry);

  try {
    return await saveTask;
  } finally {
    releaseAssets();
    if (draftSaveQueues.get(draftId) === queueEntry) {
      draftSaveQueues.delete(draftId);
    }
  }
}

/** 素材失败清理直接检查 JSON，不依赖可能写入失败的摘要索引；读取失败必须向上传递。 */
export async function readPersistedDraftAssets(draftId: string): Promise<DiyDraft['assets']> {
  if (!(await isDraftIdInCurrentScope(draftId)) && removedDraftScopes.get(draftId) !== currentDraftScope) throw new Error('当前会话无法访问此草稿');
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
      storageSession: draftStorageGeneration,
      assets: parsed.assets,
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
  const generation = draftStorageGeneration;
  // 等待读取请求之前已登记的写入；队列内部使用 loadDiyDraftFile，避免自锁。
  // 后续新增写入不延长本次等待，读取不持有全局锁或跨草稿锁。
  await draftSaveQueues.get(draftId);
  await ensureCurrentDiyDraftSchema();
  if (!(await isDraftIdInCurrentScope(draftId))) {
    return null;
  }

  if (generation !== draftStorageGeneration || switchingScope) return null;
  const draft = await loadDiyDraftFile(draftId);
  if (draft) reclaimDiyDraftAssets(draftId, draft);
  return generation === draftStorageGeneration && !switchingScope ? draft : null;
}

/** 素材入口只查索引，不为校验额外解析完整草稿文件。 */
export async function assertCurrentDiyDraftAccess(draftId: string) {
  const generation = draftStorageGeneration;
  if (!(await isDraftIdInCurrentScope(draftId)) || switchingScope || generation !== draftStorageGeneration) {
    throw new Error('当前账号无法访问此草稿，请返回首页');
  }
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
  const generation = draftStorageGeneration;
  if (switchingScope) throw new Error('正在切换账号，请稍后重试');
  await ensureCurrentDiyDraftSchema();
  if (generation !== draftStorageGeneration) throw new Error('账号已切换，请重试');
  if (params.draftId && !(await isDraftIdInCurrentScope(params.draftId))) {
    throw new Error('draftId does not exist in local drafts');
  }

  const draft = createEmptyDraft({
    ...params,
  });
  draft.storageSession = generation;
  newDraftSessions.set(draft.draftId, generation);
  return saveDiyDraft(draft);
}
