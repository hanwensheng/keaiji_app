import type { DiyDraft } from '../document/types';
import {
  buildDraftSummary,
  cloneDraft,
  createNowIsoString,
  resetDraftFactoryComposite,
} from '../document/queries';

/** 克隆后应用编辑修改，更新摘要并废弃旧成图；不直接写入 React 状态或持久化。 */
export function applyEditorCommand(draft: DiyDraft, mutator: (next: DiyDraft) => void) {
  const next = cloneDraft(draft);
  mutator(next);
  next.updatedAt = createNowIsoString();
  next.summary = buildDraftSummary(next);
  next.renderedPreviewUri = undefined;
  next.renderedPreviewRemoteUri = undefined;
  next.printImg1Uri = undefined;
  next.printImg1RemoteUri = undefined;
  next.printImg2Uri = undefined;
  next.printImg2RemoteUri = undefined;
  resetDraftFactoryComposite(next);
  return next;
}
