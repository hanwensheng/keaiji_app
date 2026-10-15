import { cloneDraft } from '../document/queries';
import type { DiyCraftMode, DiyDraft } from '../document/types';
export { acquireDiyExportAssetLease, waitForDiyExportAssetLeases } from './asset-lease';

export type ExportLayerMode = 'composite' | 'background' | 'foreground';

export type ExportSnapshot = {
  draft: DiyDraft;
  craftMode: DiyCraftMode;
  assetUris: Record<string, string>;
  signature: string;
};

/** 比较绘制输入，不以保存时间或已生成文件判断版本，避免自动保存误伤截图。 */
export function createExportSignature(draft: DiyDraft) {
  return JSON.stringify({
    draftId: draft.draftId,
    product: draft.product,
    scenes: draft.scenes,
    assets: draft.assets,
  });
}

/** 队列实际开始时固定整组输入；素材路径跟随同一草稿，不再读取页面实时 map。 */
export function buildExportSnapshot(draft: DiyDraft, craftMode: DiyCraftMode): ExportSnapshot {
  const snapshotDraft = cloneDraft(draft);
  return {
    draft: snapshotDraft,
    craftMode,
    assetUris: Object.fromEntries(snapshotDraft.assets.map((asset) => [asset.id, asset.uri])),
    signature: createExportSignature(snapshotDraft),
  };
}

/** 保留当前截图顺序；单层前景截图映射 printImg1，纯定位图继续由工厂边界处理。 */
export function buildPrintExportPlan(craftMode: DiyCraftMode): ExportLayerMode[] {
  return craftMode === 'dual'
    ? ['composite', 'background', 'foreground']
    : ['composite', 'foreground'];
}

export function isExportSnapshotCurrent(snapshot: ExportSnapshot, draft: DiyDraft | null | undefined) {
  return Boolean(draft && snapshot.signature === createExportSignature(draft));
}
