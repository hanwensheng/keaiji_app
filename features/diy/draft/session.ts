/**
 * 产品会话流程：解析当前草稿、补齐目录资源、切换机型/工艺/商品选择。
 * 保留产品快照规则；修改内容后经 storage 保存，文件清理由 files 执行。
 */
import type { DiyDraft, DiyDraftProduct, DiyDraftColorVariant, DiyCraftMode } from '../document/types';
import { DIY_DEFAULT_DUAL_BACKGROUND_OPACITY } from '../document/constants';
import { resetDraftFactoryComposite, createNowIsoString } from '../document/queries';
import { normalizeDeviceModelForMatch } from '@/utils/normalize-device-model';
import { applyDraftProductSelection, resetDraftForCraftMode, resetDraftForDevice } from './product';
import { clearDraftRenderedImages } from './rendered-images';
import { resetDraftAssetsDirectory } from './files';
import {
  updatePersistedDiyDraft,
  loadDiyDraft,
  createDiyDraft,
  setActiveDiyDraftId,
  getActiveDiyDraftId,
  clearActiveDiyDraftId,
  readDiyDraftIndex,
} from './storage';

/** 产品字段仅颜色列表为嵌套结构；固定排队输入，并保留显式 undefined 清空字段。 */
function snapshotProductPatch<T extends Partial<DiyDraftProduct>>(patch: T): T {
  const snapshot = { ...patch };
  if (patch.colorVariants) snapshot.colorVariants = patch.colorVariants.map(variant => ({ ...variant }));
  return snapshot;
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
  draft.exports.factoryTifStatus = 'idle';
  draft.exports.factoryTifUri = undefined;
  draft.exports.factoryTifGeneratedAt = undefined;
  draft.exports.factoryTifTemplateKey = undefined;
  draft.exports.factoryTifError = undefined;
  // factoryComposite* 已由 clearDraftRenderedImages -> resetDraftFactoryComposite 统一清空。
  draft.activeScene = draft.product.craftMode === 'dual' ? 'background' : 'foreground';
  draft.status = 'editing';
  resetDraftAssetsDirectory(draft.draftId);
}

/** 清空材质标识、价格、规格及底图；保留机型与效果，由上层决定清理范围。 */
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

/** 原位补齐目录资源，返回是否有变化；保留已选产品快照，线稿/定位图按专门规则刷新。 */
function applyLatestDraftModelAssets(draft: DiyDraft, patch: Partial<DiyDraftModelPatch>) {
  let changed = false;
  let shouldInvalidateRenderedImages = false;
  const updateField = <Key extends keyof DiyDraftModelPatch>(
    key: Key,
    affectsRenderedImages: boolean
  ) => {
    const nextValue = patch[key];

    // 已存草稿持有产品快照；目录地址轮换时不覆盖已有字段，
    // 避免使用户保存的成图与首页缩略图无故失效。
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

/** 只有目录补齐产生实际变化时才保存，避免会话恢复无意义地重复落盘。 */
async function refreshDraftModelAssets(
  draft: DiyDraft,
  patch: Partial<DiyDraftModelPatch>
) {
  const snapshot = snapshotProductPatch(patch);
  return updatePersistedDiyDraft(draft.draftId, async latest => {
    // 目录补齐也按队首最新文档判断，不能把读取期间的旧机型资源覆盖到新机型。
    if (latest.product.modelId !== draft.product.modelId || latest.product.modelName !== draft.product.modelName ||
      latest.product.brandId !== draft.product.brandId || latest.product.brandName !== draft.product.brandName) return latest;
    applyLatestDraftModelAssets(latest, snapshot);
    return latest;
  }, { skipUnchanged: true });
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
  // 参数也固定在调用时，等待其他写入期间不受页面对象后续修改影响。
  const snapshot = snapshotProductPatch(patch);
  return updatePersistedDiyDraft(draftId, async draft => {
    applyDraftProductSelection(draft, snapshot);
    return draft;
  });
}

/**
 * 清空草稿中的设计内容，但保留草稿与机型信息。
 */
export async function clearDraftDesign(draftId: string) {
  return updatePersistedDiyDraft(draftId, async draft => {
    clearDraftEditorContent(draft);
    draft.product.effectKey = undefined;
    draft.product.effectId = undefined;
    draft.product.effectLabel = undefined;
    draft.product.effectPrice = undefined;
    clearDraftMaterialSelection(draft);
    return draft;
  });
}

/**
 * 切换草稿工艺模式，并重置当前设计内容。
 */
export async function updateDraftCraftMode(draftId: string, craftMode: DiyCraftMode) {
  return updatePersistedDiyDraft(draftId, async latest => {
    if (latest.product.craftMode !== craftMode) {
      resetDraftForCraftMode(latest, craftMode);
      resetDraftAssetsDirectory(draftId);
    }
    return latest;
  }, { skipUnchanged: true });
}

/**
 * 切换当前工作区的手机型号，并清空已有选择与编辑数据。
 * 该操作会保留原草稿 ID，使顶部 tab 仍然是同一个工作区。
 */
export async function replaceDraftDevice(
  draftId: string,
  params: {
    brandId?: string; brandLogoUri?: string; colorVariants?: DiyDraftColorVariant[]; activeColorVariantId?: string;
    caseBaseImageUri?: string; caseBackImageUri?: string; caseMaterialImageUri?: string; caseLineImageUri?: string;
    caseRingImageUri?: string; caseKnifeImageUri?: string; caseKnifeRingImageUri?: string; caseMaskImageUri?: string;
    caseModelGlbUri?: string; modelId?: string; modelName: string; brandName?: string;
  }
) {
  const snapshot = snapshotProductPatch(params);
  return updatePersistedDiyDraft(draftId, async draft => {
    resetDraftForDevice(draft, snapshot);
    resetDraftAssetsDirectory(draftId);
    return draft;
  });
}
