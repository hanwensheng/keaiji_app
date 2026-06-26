export type FactoryTiffStatus = 'idle' | 'generating' | 'ready' | 'failed';

export type FactoryTiffJobState = {
  status: FactoryTiffStatus;
  uri?: string;
  error?: string;
};

export type FactoryTiffBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type FactoryTiffTemplateConfig = {
  key: string;
  width: number;
  height: number;
  dpi: number;
  templateAsset: number;
  baseImageAsset: number;
  guideImageAsset: number;
  singleLayerBounds: FactoryTiffBounds;
  backgroundLayerBounds: FactoryTiffBounds;
  foregroundLayerBounds: FactoryTiffBounds;
};
