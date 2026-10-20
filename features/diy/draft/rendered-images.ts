/**
 * 导出文件生命周期：保存临时截图、恢复沙盒路径并使旧成图失效。
 * 失效同时清理工厂合成缓存，避免订单复用旧印刷结果。
 */
import type { DiyDraft } from '../document/types';
import { Directory, File } from 'expo-file-system';
import { IS_WEB } from '@/utils/file-system';
import { resetDraftFactoryComposite } from '../document/queries';
import {
  copyDraftFileToDirectory,
  resolveAssetExtension,
  getDraftDirectory,
  getDraftAssetsDirectory,
} from './files';

/** 在写 JSON 前将临时导出图复制进草稿目录；已有目录内文件与 data URI 原样保留。 */
export function persistDraftRenderedImages(draft: DiyDraft, draftDirectory: Directory | null) {
  if (!draftDirectory) {
    return;
  }

  const persistImage = (sourceUri: string | undefined, filePrefix: string) => {
    if (!sourceUri || sourceUri.startsWith('data:')) {
      return sourceUri;
    }

    // 每次新导出使用独立文件名，避免 RN Image / WebView 按旧 URI 复用旧像素。
    if (sourceUri.startsWith(draftDirectory.uri)) {
      return sourceUri;
    }

    return (
      copyDraftFileToDirectory({
        sourceUri,
        directory: draftDirectory,
        fileName: `${filePrefix}_${Date.now()}${resolveAssetExtension({ uri: sourceUri })}`,
      }) ?? sourceUri
    );
  };

  draft.exports.renderedPreviewUri = persistImage(draft.exports.renderedPreviewUri, 'rendered_preview');
  draft.exports.previewBackgroundTextureUri = persistImage(draft.exports.previewBackgroundTextureUri, 'preview_background');
  draft.exports.previewForegroundTextureUri = persistImage(draft.exports.previewForegroundTextureUri, 'preview_foreground');
  draft.exports.printImg1Uri = persistImage(draft.exports.printImg1Uri, 'print_img_1');
  draft.exports.printImg2Uri = persistImage(draft.exports.printImg2Uri, 'print_img_2');
}

/**
 * 导出图始终以当前草稿目录里的版本化副本为准。
 * captureRef 的临时 URI 在杀进程后会失效，因此只恢复当前结构保存的文件名。
 */
export function restorePersistedDraftRenderedImages(draft: DiyDraft) {
  if (IS_WEB) {
    return;
  }

  const draftDirectory = getDraftDirectory(draft.draftId);
  const resolveCurrentDraftFile = (fileName?: string) => {
    if (!fileName) {
      return undefined;
    }

    const file = new File(draftDirectory, fileName);
    return file.exists ? file.uri : undefined;
  };
  const resolvePersistedUri = (fallbackUri?: string) => {
    try {
      if (!fallbackUri) {
        return undefined;
      }

      const currentFile = new File(fallbackUri);
      if (currentFile.exists) {
        return currentFile.uri;
      }

      const versionedFileName = decodeURIComponent(
        fallbackUri.split(/[?#]/, 1)[0]?.split('/').pop() ?? ''
      );

      return resolveCurrentDraftFile(versionedFileName);
    } catch {
      return undefined;
    }
  };

  draft.exports.renderedPreviewUri = resolvePersistedUri(draft.exports.renderedPreviewUri);
  draft.exports.previewBackgroundTextureUri = resolvePersistedUri(draft.exports.previewBackgroundTextureUri);
  draft.exports.previewForegroundTextureUri = resolvePersistedUri(draft.exports.previewForegroundTextureUri);
  draft.exports.printImg1Uri = resolvePersistedUri(draft.exports.printImg1Uri);
  draft.exports.printImg2Uri = resolvePersistedUri(draft.exports.printImg2Uri);

  const assetsDirectory = getDraftAssetsDirectory(draft.draftId);
  draft.assets = draft.assets.map((asset) => {
    // 只恢复当前草稿持有的预览副本；文件丢失时丢弃字段，让画布回退原图。
    let previewUri: string | undefined;
    if (asset.previewUri) {
      try {
        const fileName = decodeURIComponent(asset.previewUri.split(/[?#]/, 1)[0]?.split('/').pop() ?? '');
        const preview = fileName ? new File(assetsDirectory, fileName) : undefined;
        if (preview?.exists) previewUri = preview.uri;
      } catch { /* 非法路径与缺失预览不影响原图恢复。 */ }
    }
    asset = { ...asset, previewUri };
    try {
      const currentFile = new File(asset.uri);
      if (currentFile.exists) {
        return asset;
      }

      const assetFileName = asset.fileName || decodeURIComponent(
        asset.uri.split(/[?#]/, 1)[0]?.split('/').pop() ?? ''
      );
      const persistedFile = assetFileName ? new File(assetsDirectory, assetFileName) : undefined;

      return persistedFile?.exists
        ? { ...asset, uri: persistedFile.uri }
        : asset;
    } catch {
      return asset;
    }
  });
}

/** 原位清理本地/远端预览和印刷图，并使依赖印刷图的工厂合成结果失效。 */
export function clearDraftRenderedImages(draft: DiyDraft) {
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
  // 印刷图一旦失效,基于它合成的工厂合成图必然同样失效。
  // 集中在此清空,避免修改点遗漏导致订单确认页复用上次合成的旧成图。
  resetDraftFactoryComposite(draft);
}
