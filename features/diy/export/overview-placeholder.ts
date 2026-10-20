import type { DiyDraft } from '../document/types';
import { createPreviewExportVersion } from './snapshot';

/** 展示纹理以 100% 元素透明度导出；有单独元素透明度时用恢复占位，避免错误呈现。 */
export function getOverviewPlaceholderTextures(draft: DiyDraft, fileExists: (uri: string) => boolean) {
  if (draft.exports.previewExportVersion !== createPreviewExportVersion(draft)) return null;
  const elements = [...draft.scenes.background.elements, ...draft.scenes.foreground.elements];
  if (elements.some(element => element.visible && element.opacity !== 1)) return null;
  const foreground = draft.exports.previewForegroundTextureUri;
  const background = draft.exports.previewBackgroundTextureUri;
  if (!foreground || !fileExists(foreground) ||
    (draft.product.craftMode === 'dual' && (!background || !fileExists(background)))) return null;
  return { background, foreground };
}
