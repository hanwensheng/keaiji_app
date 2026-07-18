import { prefetchModelUris } from '@/features/app-cache/model-cache';

import { listCatalogEffects, listCatalogMaterials } from './repository';
import type { CatalogEffect, CatalogMaterial } from './types';

let effectModelPrefetchPromise: Promise<void> | null = null;
let catalogSelectionAssetsPrefetchPromise: Promise<void> | null = null;
let catalogEffectsPromise: Promise<CatalogEffect[]> | null = null;
let catalogMaterialsPromise: Promise<CatalogMaterial[]> | null = null;

function loadCatalogEffects() {
  if (!catalogEffectsPromise) {
    catalogEffectsPromise = listCatalogEffects().catch((error) => {
      catalogEffectsPromise = null;
      throw error;
    });
  }

  return catalogEffectsPromise;
}

function loadCatalogMaterials() {
  if (!catalogMaterialsPromise) {
    catalogMaterialsPromise = listCatalogMaterials().catch((error) => {
      catalogMaterialsPromise = null;
      throw error;
    });
  }

  return catalogMaterialsPromise;
}

function collectUris(uris: (string | undefined | null)[]) {
  return Array.from(
    new Set(
      uris
        .map((uri) => uri?.trim())
        .filter((uri): uri is string => Boolean(uri))
    )
  );
}

function collectEffectModelUris(effects: CatalogEffect[]) {
  return collectUris(effects.flatMap((effect) => [...effect.modelLinks, effect.effectModelGlbUri]));
}

function collectInitialEffectModelUris(effects: CatalogEffect[]) {
  const initialEffect = effects.find((effect) => effect.modelLinks.length > 0 || effect.effectModelGlbUri);

  if (!initialEffect) {
    return [];
  }

  return collectUris([initialEffect.modelLinks[0], initialEffect.effectModelGlbUri]);
}

function collectEffectImageUris(effects: CatalogEffect[]) {
  return collectUris(effects.flatMap((effect) => [effect.imageUri, ...effect.previewImageUris]));
}

function collectMaterialModelUris(materials: CatalogMaterial[]) {
  return collectUris(materials.map((material) => material.caseModelGlbUri));
}

function collectMaterialImageUris(materials: CatalogMaterial[]) {
  return collectUris(materials.flatMap((material) => [material.imageUri, ...material.previewImageUris]));
}

export function prefetchCatalogEffectModels(priority: 'high' | 'normal' = 'normal') {
  if (!effectModelPrefetchPromise || priority === 'high') {
    effectModelPrefetchPromise = loadCatalogEffects()
      .then((effects) => prefetchModelUris(collectEffectModelUris(effects), priority, 'model'))
      .catch(() => undefined);
  }

  return effectModelPrefetchPromise;
}

/**
 * 启动后预热选择呈现效果与材质会长期复用的图片和模型资源。
 * 只进入低优先级缓存队列，绝不等待或阻塞协议、GIF、首页和草稿创建。
 */
export function prefetchCatalogSelectionAssets(priority: 'high' | 'normal' = 'normal') {
  if (!catalogSelectionAssetsPrefetchPromise || priority === 'high') {
    catalogSelectionAssetsPrefetchPromise = Promise.all([loadCatalogEffects(), loadCatalogMaterials()])
      .then(([effects, materials]) => {
        const initialEffectModelUris = collectInitialEffectModelUris(effects);
        const allModelUris = [...collectEffectModelUris(effects), ...collectMaterialModelUris(materials)];
        const remainingModelUris = allModelUris.filter((uri) => !initialEffectModelUris.includes(uri));
        const imageUris = [...collectEffectImageUris(effects), ...collectMaterialImageUris(materials)];

        // Queue order matters: one large GLB at most may run before card images. The rest
        // stay behind the images so entering the effect/material pages is not blocked by models.
        return Promise.all([
          // The initial effect model is the first stage asset. Start it immediately so the
          // five-second entry animation gives it time to finish before the effect page opens.
          prefetchModelUris(initialEffectModelUris, 'high', 'model'),
          prefetchModelUris(imageUris, priority, 'image'),
          prefetchModelUris(remainingModelUris, priority, 'model'),
        ]);
      })
      .then(() => undefined)
      .catch(() => undefined);
  }

  return catalogSelectionAssetsPrefetchPromise;
}
