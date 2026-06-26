export type FactoryTiffBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type GenerateFactoryTiffInput = {
  baseImageUri: string;
  guideImageUri: string;
  foregroundImageUri: string;
  backgroundImageUri?: string;
  outputUri: string;
  width: number;
  height: number;
  dpi: number;
  foregroundBounds: FactoryTiffBounds;
  backgroundBounds?: FactoryTiffBounds;
};

export type GenerateFactoryTiffResult = {
  uri: string;
  width: number;
  height: number;
  dpi: number;
  colorMode: 'CMYK';
};

export function generateFactoryTiff(
  input: GenerateFactoryTiffInput
): Promise<GenerateFactoryTiffResult>;

declare const _default: {
  generateFactoryTiff: typeof generateFactoryTiff;
};

export default _default;
