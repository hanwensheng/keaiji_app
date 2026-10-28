import { DIY_DEFAULT_DUAL_BACKGROUND_OPACITY } from '../document/constants';
import type { DiyCraftMode, DiyDraft, DiyDraftColorVariant, DiyDraftProduct } from '../document/types';
import { resetDraftFactoryComposite } from '../document/queries';

/** 产品选择变化的领域结果；持久化由 draft/storage 负责。 */
export function applyDraftProductSelection(draft: DiyDraft, patch: Partial<DiyDraftProduct>) {
  const effectChanged = ['effectKey', 'effectId', 'effectLabel'].some((key) =>
    patch[key as keyof DiyDraftProduct] !== undefined && patch[key as keyof DiyDraftProduct] !== draft.product[key as keyof DiyDraftProduct]
  );
  const materialChanged = ['materialKey', 'materialId', 'materialLabel', 'caseMaterialImageUri', 'materialVariantKey', 'materialVariantLabel'].some((key) =>
    patch[key as keyof DiyDraftProduct] !== undefined && patch[key as keyof DiyDraftProduct] !== draft.product[key as keyof DiyDraftProduct]
  );
  const previewChanged = ['caseBaseImageUri', 'caseBackImageUri', 'caseMaterialImageUri', 'caseMaskImageUri', 'caseModelGlbUri', 'effectKey', 'materialKey', 'craftMode', 'materialVariantKey'].some((key) =>
    patch[key as keyof DiyDraftProduct] !== undefined && patch[key as keyof DiyDraftProduct] !== draft.product[key as keyof DiyDraftProduct]
  );

  draft.product = { ...draft.product, ...patch };
  if (effectChanged) {
    clearDraftEditorContent(draft);
    clearDraftMaterialSelection(draft);
  } else if (materialChanged) {
    clearDraftEditorContent(draft);
  } else if (previewChanged) {
    invalidateOutput(draft);
  }
  return draft;
}

/** 原位切换工艺并重置双场景与输出；文件清理和持久化由产品会话流程负责。 */
export function resetDraftForCraftMode(draft: DiyDraft, craftMode: DiyCraftMode) {
  draft.product.craftMode = craftMode;
  draft.scenes.background.elements = [];
  draft.scenes.background.backgroundOpacity = 1;
  draft.scenes.foreground.elements = [];
  draft.scenes.foreground.backgroundOpacity = craftMode === 'dual' ? DIY_DEFAULT_DUAL_BACKGROUND_OPACITY : 1;
  draft.assets = [];
  draft.activeScene = craftMode === 'dual' ? 'background' : 'foreground';
  draft.status = 'editing';
  invalidateOutput(draft);
  return draft;
}

/** 原位替换机型快照并清空材质/设计，保留草稿 ID；不执行文件或存储操作。 */
export function resetDraftForDevice(draft: DiyDraft, params: {
  brandId?: string; brandLogoUri?: string; colorVariants?: DiyDraftColorVariant[]; activeColorVariantId?: string;
  caseBaseImageUri?: string; caseBackImageUri?: string; caseMaterialImageUri?: string; caseLineImageUri?: string;
  caseRingImageUri?: string; caseKnifeImageUri?: string; caseKnifeRingImageUri?: string; caseMaskImageUri?: string;
  caseModelGlbUri?: string; modelId?: string; modelName: string; brandName?: string;
}) {
  Object.assign(draft.product, params);
  clearMaterial(draft);
  clearDesign(draft);
  draft.product.caseMaterialImageUri = undefined;
  draft.activeScene = draft.product.craftMode === 'dual' ? 'background' : 'foreground';
  draft.status = 'editing';
  return draft;
}

/** 仅清理设计引用与派生输出，供产品选择变化复用；不删除磁盘文件。 */
function clearDesign(draft: DiyDraft) {
  draft.scenes.background.elements = [];
  draft.scenes.foreground.elements = [];
  draft.assets = [];
  invalidateOutput(draft);
}

/** 清空材质标识、规格与价格；材质图的清理由具体产品切换流程决定。 */
function clearMaterial(draft: DiyDraft) {
  draft.product.materialKey = undefined;
  draft.product.materialId = undefined;
  draft.product.materialLabel = undefined;
  draft.product.materialCasePrice = undefined;
  draft.product.materialRingPrice = undefined;
  draft.product.materialPrice = undefined;
  draft.product.materialVariantKey = undefined;
  draft.product.materialVariantLabel = undefined;
}

/** 产品视觉输入变化后回到编辑态，同时废弃预览、印刷和工厂成图。 */
function invalidateOutput(draft: DiyDraft) {
  draft.status = 'editing';
  draft.exports.printExportVersion = undefined;
  draft.exports.previewExportVersion = undefined;
  draft.exports.uploadedImages = undefined;
  draft.exports.previewBackgroundTextureUri = undefined;
  draft.exports.previewForegroundTextureUri = undefined;
  draft.exports.renderedPreviewUri = undefined;
  draft.exports.renderedPreviewRemoteUri = undefined;
  draft.exports.printImg1Uri = undefined;
  draft.exports.printImg1RemoteUri = undefined;
  draft.exports.printImg2Uri = undefined;
  draft.exports.printImg2RemoteUri = undefined;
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
  invalidateOutput(draft);
  draft.exports.factoryTifStatus = 'idle';
  draft.exports.factoryTifUri = undefined;
  draft.exports.factoryTifGeneratedAt = undefined;
  draft.exports.factoryTifTemplateKey = undefined;
  draft.exports.factoryTifError = undefined;
  // 工厂合成字段由 invalidateOutput 统一失效。
  draft.activeScene = draft.product.craftMode === 'dual' ? 'background' : 'foreground';
  draft.status = 'editing';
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

/** 清空设计和效果/材质选择；仅改变文档，成功保存后才回收文件。 */
export function clearDraftDesignContent(draft: DiyDraft) {
  clearDraftEditorContent(draft);
  draft.product.effectKey = undefined;
  draft.product.effectId = undefined;
  draft.product.effectLabel = undefined;
  draft.product.effectPrice = undefined;
  clearDraftMaterialSelection(draft);
  return draft;
}
