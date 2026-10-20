import type { DiyDraft, DiyElement, DiySceneKey } from '../document/types';
import { resetDraftFactoryComposite } from '../document/queries';

/** 将旋转角归一到一圈，接近零度时吸附；非有限数值回退到零。 */
export function normalizeRotation(value: number) {
  if (!Number.isFinite(value)) return 0;
  const normalized = ((value % 360) + 360) % 360;
  return normalized <= 0.75 || normalized >= 359.25 ? 0 : normalized;
}

/** 跨双场景按元素 ID 查找；无草稿或已删除元素返回 undefined。 */
export function findDiyElementLocation(draft: DiyDraft | null, elementId?: string) {
  if (!draft || !elementId) return undefined;
  for (const sceneKey of ['background', 'foreground'] as const) {
    const element = draft.scenes[sceneKey].elements.find((item) => item.id === elementId);
    if (element) return { sceneKey, element };
  }
  return undefined;
}

/** 比较图层内容及场景/待确认状态；不包含导出文件，避免导出引发编辑变更。 */
export function createDraftEditSignature(draft: DiyDraft) {
  return JSON.stringify({ activeScene: draft.activeScene, background: draft.scenes.background.elements, foreground: draft.scenes.foreground.elements, pendingCutoutAssetId: draft.pendingCutoutAssetId, pendingCutoutSceneKey: draft.pendingCutoutSceneKey });
}

/** 低成本刷新提示，依赖 updatedAt 与集合数量；不用于证明完整内容一致。 */
export function createDraftQuickSignature(draft: DiyDraft) {
  return [draft.updatedAt, draft.activeScene, draft.assets.length, draft.pendingCutoutAssetId ?? '', draft.pendingCutoutSceneKey ?? '', draft.scenes.background.elements.length, draft.scenes.foreground.elements.length].join('|');
}

/** 原位废弃编辑快照的派生成图，不触发存储；调用方负责提交该快照。 */
export function clearDraftRenderedImagesSnapshot(draft: DiyDraft) {
  draft.exports.previewBackgroundTextureUri = undefined;
  draft.exports.previewForegroundTextureUri = undefined;
  draft.exports.renderedPreviewUri = undefined;
  draft.exports.renderedPreviewRemoteUri = undefined;
  draft.exports.printImg1Uri = undefined;
  draft.exports.printImg1RemoteUri = undefined;
  draft.exports.printImg2Uri = undefined;
  draft.exports.printImg2RemoteUri = undefined;
  resetDraftFactoryComposite(draft);
  return draft;
}

export type { DiyElement, DiySceneKey };
