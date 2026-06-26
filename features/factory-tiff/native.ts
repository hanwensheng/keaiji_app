import { NativeModules, Platform } from 'react-native';

import type { FactoryTiffBounds } from './types';

type NativeFactoryTiffModule = {
  generateFactoryTiff(input: {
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
  }): Promise<{ uri: string; width: number; height: number; dpi: number; colorMode: 'CMYK' }>;
};

const nativeModule = NativeModules.KeaijiFactoryTiff as NativeFactoryTiffModule | undefined;

export function isFactoryTiffNativeAvailable() {
  return Platform.OS !== 'web' && Boolean(nativeModule?.generateFactoryTiff);
}

export async function generateFactoryTiffNative(
  input: Parameters<NativeFactoryTiffModule['generateFactoryTiff']>[0]
) {
  if (!nativeModule?.generateFactoryTiff) {
    throw new Error('当前安装包暂不支持工厂 TIFF 合成，请重新安装最新开发包。');
  }

  return nativeModule.generateFactoryTiff(input);
}
