export type ComposeFactoryPngInput = {
  designImageUri: string;
  knifeImageUri: string;
  outputUri: string;
  /** 期望输出的设计图层像素尺寸。 */
  targetWidth?: number;
  targetHeight?: number;
  /** 设计图水平居中参考区宽(缺省=定位图宽)。 */
  centerWidth?: number;
  /** 设计图垂直居中参考区高(缺省=定位图高)。 */
  centerHeight?: number;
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
