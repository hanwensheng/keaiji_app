/** 草稿私有素材回收。只扫描 assets 直属文件；其他目录、导出文件与系统相册不在范围内。 */
import type { DiyDraft } from '../document/types';
import { toDiyDocument } from '../document/mapping';
import { restorePersistedDraftRenderedImages } from './rendered-images';
import { Directory, File } from 'expo-file-system';
import { IS_WEB } from '@/utils/file-system';
import { DIY_DRAFT_SCHEMA_VERSION } from '../document/constants';
import { acquireDiyExportAssetLease, isDiyAssetLeased, subscribeDiyAssetRelease } from '../export/asset-lease';
import { getDraftAssetsDirectory, getDraftRootDirectory } from './files';

const pending = new Set<string>();
const prepared = new Map<string, () => void>();

/** 从原图复制前保护目标和预览，直到 JSON 接管所有权或任务放弃。 */
export function retainPreparedDiyAsset(id: string, uris: string[]) {
  prepared.set(id, acquireDiyExportAssetLease(uris));
}
export function releasePreparedDiyAsset(id: string) {
  const release = prepared.get(id);
  prepared.delete(id);
  release?.();
}

function collectUris(value: unknown, uris: Set<string>) {
  if (typeof value === 'string') uris.add(value);
  else if (Array.isArray(value)) value.forEach(item => collectUris(item, uris));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => collectUris(item, uris));
}

/** 同步读取引用并删除，中间没有 await；不能在检查后让另一写入复活引用。
 * 检查所有草稿（含其他账号），保护复制失败时回退的跨草稿 URI。
 * 任一 JSON 损坏/读取失败即整轮保留，下次加载、保存或租约释放时重试。 */
function sweep() {
  if (IS_WEB || pending.size === 0) return;
  try {
    const root = getDraftRootDirectory();
    if (!root.exists) return;
    const referenced = new Set<string>();
    for (const entry of root.list()) {
      if (!(entry instanceof Directory)) continue;
      const file = new File(entry, 'draft.json');
      if (!file.exists) continue;
      const raw = JSON.parse(file.textSync());
      if (raw.schemaVersion !== DIY_DRAFT_SCHEMA_VERSION || !raw.draftId || !raw.product?.craftMode ||
        !Array.isArray(raw.scenes?.background?.elements) || !Array.isArray(raw.scenes?.foreground?.elements) ||
        !Array.isArray(raw.assets) || raw.assets.some((asset: { id?: string; kind?: string; uri?: string } | null) =>
          !asset?.id || !asset.kind || !asset.uri)) return;
      collectUris(raw, referenced);
      // iOS 沙盒位置变化后，保存的旧容器地址仍对应当前目录同名副本。
      const restored = toDiyDocument(raw);
      restorePersistedDraftRenderedImages(restored);
      collectUris(restored, referenced);
    }
    for (const draftId of pending) {
      const directory = getDraftAssetsDirectory(draftId);
      if (!directory.exists) { pending.delete(draftId); continue; }
      let deferred = false;
      for (const entry of directory.list()) {
        if (!(entry instanceof File) || referenced.has(entry.uri)) continue;
        if (isDiyAssetLeased(entry.uri)) { deferred = true; continue; }
        try { entry.delete(); }
        catch { deferred = true; }
      }
      if (!deferred) pending.delete(draftId);
    }
  } catch (error) {
    console.warn('DIY 素材回收暂缓，下次检查重试', error);
  }
}

/** 保存成功后或重新加载时检查，可恢复上次异常退出留下的未提交原图/预览。 */
export function reclaimDiyDraftAssets(draftId: string, committed?: DiyDraft) {
  if (IS_WEB) return;
  pending.add(draftId);
  if (committed) {
    // 日常移动/文字自动保存通常没有孤儿；先用刚保存/加载的真值筛选，
    // 无可删候选时不跨草稿同步读取全部 JSON。
    try {
      const directory = getDraftAssetsDirectory(draftId);
      const referenced = new Set<string>();
      collectUris(committed, referenced);
      const candidates = directory.exists ? directory.list().filter(entry =>
        entry instanceof File && !referenced.has(entry.uri)) : [];
      if (candidates.length === 0) { pending.delete(draftId); return; }
      if (candidates.every(entry => isDiyAssetLeased(entry.uri))) return;
    } catch { /* 无法预筛选时由完整检查保守处理。 */ }
  }
  sweep();
}
let releaseSweepScheduled = false;
subscribeDiyAssetRelease(() => {
  // React effect 重放/同帧宿主交接可以先重新获取租约，避免 cleanup/create 间隙删图。
  if (releaseSweepScheduled) return;
  releaseSweepScheduled = true;
  void Promise.resolve().then(() => { releaseSweepScheduled = false; sweep(); });
});
