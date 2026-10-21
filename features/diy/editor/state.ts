import type { DiyDraft, DiyElement, DiySceneKey } from '../document/types';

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

/** 比较图层内容及场景状态；不包含导出文件，避免导出引发编辑变更。 */
export function createDraftEditSignature(draft: DiyDraft) {
  return JSON.stringify({ activeScene: draft.activeScene, background: draft.scenes.background.elements, foreground: draft.scenes.foreground.elements });
}

export type { DiyElement, DiySceneKey };
