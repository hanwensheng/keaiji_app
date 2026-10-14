import { File } from 'expo-file-system';
import type { DiyDraftAsset } from '../document/types';
import { resolveDiyCanvasPreviewUri } from '../image/canvas-preview-cache';
import { retainDiyCanvasVariants } from '../image/canvas-variant-cache';
import { IS_WEB, deleteFileIfExists } from '@/utils/file-system';
import { ensureDraftDirectories } from './files';

/**
 * 大图导入后将受控 PNG 复制进草稿目录，缓存只持有临时源，不能删除持久副本。
 * 小图直接使用原图；Web 不持久化 native 临时路径。失败不阻断图片导入。
 */
export async function persistDraftAssetPreview(draftId: string, asset: DiyDraftAsset) {
  if (IS_WEB) return undefined;
  const release = retainDiyCanvasVariants();
  let targetUri: string | undefined;
  try {
    const preview = await resolveDiyCanvasPreviewUri(asset.uri);
    if (preview === asset.uri) return undefined;
    const { assetsDirectory } = ensureDraftDirectories(draftId);
    if (!assetsDirectory) return undefined;
    const target = new File(assetsDirectory, `${asset.id}_preview.png`);
    targetUri = target.uri;
    new File(preview).copy(target);
    return target.uri;
  } catch (error) {
    if (targetUri) {
      try { deleteFileIfExists(targetUri); } catch { /* 清理失败不能阻断原图导入。 */ }
    }
    console.warn('DIY 生成素材预览失败，回退原图', error);
    return undefined;
  } finally {
    release();
  }
}
