import { DIY_MAX_TOTAL_ELEMENTS, DIY_MIN_ELEMENT_SIZE } from './constants';
import type { DiyDraft, DiyElementTransform, DiySceneKey } from './types';
import { buildDraftSummary, cloneDraft, createNowIsoString, getDiyElementCount } from './queries';

export type DiyDraftCommand = (draft: DiyDraft) => DiyDraft | null;

function findElement(draft: DiyDraft, elementId: string) {
  for (const sceneKey of ['background', 'foreground'] as const) {
    const index = draft.scenes[sceneKey].elements.findIndex((item) => item.id === elementId);
    if (index >= 0) return { sceneKey, index };
  }
  return null;
}

function commit(draft: DiyDraft, mutate: (next: DiyDraft) => void) {
  const next = cloneDraft(draft);
  mutate(next);
  next.updatedAt = createNowIsoString();
  next.summary = buildDraftSummary(next);
  // 编辑内容变化后，旧成图必须失效，避免订单或预览读取过期结果。
  next.renderedPreviewUri = undefined;
  next.renderedPreviewRemoteUri = undefined;
  next.printImg1Uri = undefined;
  next.printImg1RemoteUri = undefined;
  next.printImg2Uri = undefined;
  next.printImg2RemoteUri = undefined;
  return next;
}

export function updateTransform(elementId: string, patch: Partial<DiyElementTransform>): DiyDraftCommand {
  return (draft) => commit(draft, (next) => {
    const found = findElement(next, elementId);
    if (!found || next.scenes[found.sceneKey].elements[found.index].locked) return;
    const element = next.scenes[found.sceneKey].elements[found.index];
    const transform = { ...element.transform, ...patch };
    transform.width = Math.max(DIY_MIN_ELEMENT_SIZE, transform.width);
    transform.height = Math.max(DIY_MIN_ELEMENT_SIZE, transform.height);
    transform.rotation = ((transform.rotation % 360) + 360) % 360;
    next.scenes[found.sceneKey].elements[found.index] = { ...element, transform, updatedAt: next.updatedAt };
  });
}

export function reorderElement(elementId: string, to: 'front' | 'back' | number): DiyDraftCommand {
  return (draft) => commit(draft, (next) => {
    const found = findElement(next, elementId);
    if (!found) return;
    const elements = next.scenes[found.sceneKey].elements;
    const [element] = elements.splice(found.index, 1);
    const target = to === 'front' ? elements.length : to === 'back' ? 0 : Math.max(0, Math.min(elements.length, to));
    elements.splice(target, 0, element);
  });
}

export function removeElement(elementId: string): DiyDraftCommand {
  return (draft) => commit(draft, (next) => {
    const found = findElement(next, elementId);
    if (found) next.scenes[found.sceneKey].elements.splice(found.index, 1);
  });
}

export function setActiveScene(scene: DiySceneKey): DiyDraftCommand {
  return (draft) => commit(draft, (next) => { next.activeScene = scene; });
}

export function canInsertDiyElement(draft: DiyDraft) {
  return getDiyElementCount(draft) < DIY_MAX_TOTAL_ELEMENTS;
}

export function applyDiyCommand(draft: DiyDraft, command: DiyDraftCommand) {
  return command(draft);
}
