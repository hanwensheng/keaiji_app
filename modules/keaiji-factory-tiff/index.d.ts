export type ComposeFactoryPngInput = {
  designImageUri: string;
  knifeImageUri: string;
  outputUri: string;
  /** 期望输出的设计图层像素尺寸。 */
  targetWidth?: number;
  targetHeight?: number;
};

export type ComposeFactoryPngResult = {
  uri: string;
  width: number;
  height: number;
};

export function composeFactoryPng(
  input: ComposeFactoryPngInput
): Promise<ComposeFactoryPngResult>;

declare const _default: {
  composeFactoryPng: typeof composeFactoryPng;
};

export default _default;
