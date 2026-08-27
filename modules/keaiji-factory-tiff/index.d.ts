export type ComposeFactoryPngInput = {
  designImageUri: string;
  knifeImageUri: string;
  outputUri: string;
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
