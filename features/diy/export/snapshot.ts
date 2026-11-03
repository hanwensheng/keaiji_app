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
export function buildExportSnapshot(
  draft: DiyDraft,
  craftMode: DiyCraftMode,
  assetSource: 'original' | 'preview' = 'original',
): ExportSnapshot {
  const snapshotDraft = cloneDraft(draft);
  return {
    draft: snapshotDraft,
    craftMode,
    assetUris: Object.fromEntries(snapshotDraft.assets.map((asset) => [
      asset.id, assetSource === 'preview' ? asset.previewUri ?? asset.uri : asset.uri,
    ])),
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

/** 固定键顺序，只绑定画布引用的素材；图库后台同步不应让未改动的设计重做高清图。
 * 快照/保存并发门禁仍使用完整 createExportSignature，不放宽事务期间的保护。 */
function createRenderVersion(draft: DiyDraft) {
  const referencedAssets = new Set(Object.values(draft.scenes).flatMap(scene => scene.elements.flatMap(element =>
    element.type === 'image' || element.type === 'cutout' ? [element.assetId] : [])));
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, canonical(item)]));
    return value;
  };
  return JSON.stringify(canonical({ draftId: draft.draftId, product: draft.product, scenes: draft.scenes,
    assets: draft.assets.filter(asset => referencedAssets.has(asset.id)) }));
}

/** 改动截图/描边/尺寸语义时升级此版本。与保存时间、远端 URL 无关。 */
export function createPrintExportVersion(draft: DiyDraft) {
  // 修正 iOS 图片就绪判定后，旧的可能缺层的导出图必须整组重新生成。
  return 'print-v7-node-load:' + createRenderVersion(draft);
}

export function createPreviewExportVersion(draft: DiyDraft) {
  return 'preview-v5-node-load:' + createRenderVersion(draft);
}

/** 整组复用：只要一张缺失或设计变化，就重新导出，禁止混用不同版本。 */
export function getReusablePrintExports(draft: DiyDraft, fileExists: (uri: string) => boolean) {
  const output = draft.exports;
  if (output.printExportVersion !== createPrintExportVersion(draft)) return null;
  const required = [output.renderedPreviewUri, output.printImg1Uri,
    ...(draft.product.craftMode === 'dual' ? [output.printImg2Uri] : [])];
  if (required.some(uri => !uri || !fileExists(uri))) return null;
  return {
    expectedExportSignature: createExportSignature(draft),
    printExportVersion: output.printExportVersion,
    renderedPreviewUri: output.renderedPreviewUri!,
    printImg1Uri: output.printImg1Uri!,
    printImg2Uri: output.printImg2Uri,
  };
}
