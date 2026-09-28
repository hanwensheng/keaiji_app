import {
  Case3dModelViewer,
  hasLoadedCase3dPreview,
  loadCase3dViewerBundleSource,
  preloadCase3dViewerBundle,
} from '@/components/case-3d';
import type { PhoneCaseModelViewerProps } from '@/components/case-3d';

/** Compatibility facade. New code lives in components/case-3d. */
export const PhoneCaseModelViewer = Case3dModelViewer;

export function hasLoadedPhoneCaseViewerPreview(
  options: Pick<
    PhoneCaseModelViewerProps,
    | 'modelUrl'
    | 'baseTextureUri'
    | 'caseMaterialTextureUri'
    | 'backgroundTextureUri'
    | 'backgroundLayerOpacity'
    | 'foregroundTextureUri'
    | 'foregroundTextureUnderRing'
    | 'ringTextureUri'
    | 'renderModelAsAuthored'
  >
) {
  return hasLoadedCase3dPreview(options);
}

export const loadPhoneCaseViewerBundleSource = loadCase3dViewerBundleSource;
export const preloadPhoneCaseViewerBundle = preloadCase3dViewerBundle;
