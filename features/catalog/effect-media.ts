import type { CatalogEffect } from './types';

export type CatalogEffectMediaItem = {
  key: string;
  type: 'model' | 'image';
  imageUri?: string;
  modelUrl?: string;
  modelSequenceIndex?: number;
};

export type CatalogEffectRenderMode = 'model' | 'mixed' | 'image';

function trimUri(value?: string | null) {
  const nextValue = value?.trim();

  return nextValue || undefined;
}

function getEffectImageFallbacks(effect: CatalogEffect) {
  return [
    ...effect.previewImageUris.map((uri) => trimUri(uri)).filter((uri): uri is string => Boolean(uri)),
    trimUri(effect.imageUri),
  ].filter((uri): uri is string => Boolean(uri));
}

export function buildCatalogEffectMediaItems(
  effect?: CatalogEffect | null,
  renderMode: CatalogEffectRenderMode = 'mixed'
) {
  if (!effect) {
    return [] as CatalogEffectMediaItem[];
  }

  const imageFallbacks = getEffectImageFallbacks(effect);
  // 效果详情只展示后端模型数组的第 0 条。
  const modelLinks = effect.modelLinks.length
    ? effect.modelLinks.slice(0, 1)
    : trimUri(effect.effectModelGlbUri)
      ? [trimUri(effect.effectModelGlbUri) as string]
      : [];
  if (renderMode === 'image') {
    return imageFallbacks.map((imageUri, index) => ({
      key: `${effect.key}-image-${index}`,
      type: 'image' as const,
      imageUri,
    }));
  }

  const mediaItems: CatalogEffectMediaItem[] = modelLinks.map((modelUrl, index) => ({
    key: `${effect.key}-model-${index}`,
    type: 'model',
    modelUrl,
    imageUri: renderMode === 'mixed' ? imageFallbacks[index] ?? imageFallbacks[0] : undefined,
    modelSequenceIndex: index + 1,
  }));

  if (renderMode !== 'model' && mediaItems.length === 0 && imageFallbacks[0]) {
    mediaItems.push({
      key: `${effect.key}-image-0`,
      type: 'image',
      imageUri: imageFallbacks[0],
    });
  }

  return mediaItems;
}

export function getCatalogEffectModelCount(
  effect?: CatalogEffect | null,
  renderMode: CatalogEffectRenderMode = 'mixed'
) {
  return buildCatalogEffectMediaItems(effect, renderMode).filter((item) => item.type === 'model').length;
}

export function getCatalogEffectMediaModelCounter(
  mediaItems: CatalogEffectMediaItem[],
  mediaIndex: number
) {
  const modelCount = mediaItems.filter((item) => item.type === 'model').length;

  if (modelCount === 0) {
    return null;
  }

  const currentItem = mediaItems[mediaIndex];

  if (currentItem?.modelSequenceIndex) {
    return `${currentItem.modelSequenceIndex}/${modelCount}`;
  }

  return `${modelCount}/${modelCount}`;
}
