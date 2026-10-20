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
  next.exports.printExportVersion = undefined;
  next.exports.previewExportVersion = undefined;
  next.exports.uploadedImages = undefined;
  next.exports.previewBackgroundTextureUri = undefined;
  next.exports.previewForegroundTextureUri = undefined;
  next.exports.renderedPreviewUri = undefined;
  next.exports.renderedPreviewRemoteUri = undefined;
  next.exports.printImg1Uri = undefined;
  next.exports.printImg1RemoteUri = undefined;
  next.exports.printImg2Uri = undefined;
  next.exports.printImg2RemoteUri = undefined;
  resetDraftFactoryComposite(next);
  return next;
}
