export type ComposeFactoryPngInput = {
  designImageUri: string;
  knifeImageUri: string;
  outputUri: string;
  /** 期望输出的设计图层像素尺寸。 */
  targetWidth?: number;
  targetHeight?: number;
  /** 最终画布宽(缺省=定位图宽)。 */
  finalCanvasWidth?: number;
  /** 最终画布高(缺省=定位图高)。 */
  finalCanvasHeight?: number;
  /** 最终画布底色(#RRGGBB,缺省不填充)。 */
  finalCanvasBgColor?: string;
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
