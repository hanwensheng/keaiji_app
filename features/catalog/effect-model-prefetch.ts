import { prefetchModelUris } from '@/features/app-cache/model-cache';

import { listCatalogEffects } from './repository';

let effectModelPrefetchPromise: Promise<void> | null = null;

function collectEffectModelUris(effects: Awaited<ReturnType<typeof listCatalogEffects>>) {
  return Array.from(
    new Set(
      effects
        .flatMap((effect) => [
          ...effect.modelLinks,
          effect.effectModelGlbUri,
        ])
        .map((uri) => uri?.trim())
        .filter((uri): uri is string => Boolean(uri))
    )
  );
}

export function prefetchCatalogEffectModels(priority: 'high' | 'normal' = 'normal') {
  if (!effectModelPrefetchPromise || priority === 'high') {
    effectModelPrefetchPromise = listCatalogEffects()
      .then((effects) => prefetchModelUris(collectEffectModelUris(effects), priority, 'model'))
      .catch(() => undefined);
  }

  return effectModelPrefetchPromise;
}
