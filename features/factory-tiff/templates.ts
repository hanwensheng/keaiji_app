import type { FactoryTiffTemplateConfig } from './types';

const FULL_TEMPLATE_BOUNDS = {
  x: 0,
  y: 0,
  width: 2367,
  height: 5000,
};

export const DEFAULT_FACTORY_TIFF_TEMPLATE_KEY = '17PROMAX';

export const DEFAULT_FACTORY_TIFF_TEMPLATE: FactoryTiffTemplateConfig = {
  key: DEFAULT_FACTORY_TIFF_TEMPLATE_KEY,
  width: 2367,
  height: 5000,
  dpi: 600,
  templateAsset: require('@/assets/factory-tiff/17PROMAX.tif'),
  baseImageAsset: require('@/assets/factory-tiff/17PROMAX-template.png'),
  guideImageAsset: require('@/assets/factory-tiff/17PROMAX-guides.png'),
  singleLayerBounds: {
    x: 241,
    y: 205,
    width: 1886,
    height: 3902,
  },
  backgroundLayerBounds: FULL_TEMPLATE_BOUNDS,
  foregroundLayerBounds: FULL_TEMPLATE_BOUNDS,
};

export function resolveFactoryTiffTemplate() {
  return DEFAULT_FACTORY_TIFF_TEMPLATE;
}
