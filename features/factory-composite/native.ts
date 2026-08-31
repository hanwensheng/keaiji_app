import { NativeModules, Platform } from 'react-native';

type NativeFactoryCompositeModule = {
  composeFactoryPng(input: {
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
  }): Promise<{ uri: string; width: number; height: number }>;
};

// 历史模块名 KeaijiFactoryTiff 保留,方法已从 TIFF 编码改为 PNG 合成。
const nativeModule = NativeModules.KeaijiFactoryTiff as NativeFactoryCompositeModule | undefined;

export function isFactoryCompositeNativeAvailable() {
  return Platform.OS !== 'web' && Boolean(nativeModule?.composeFactoryPng);
}

export async function composeFactoryPngNative(
  input: Parameters<NativeFactoryCompositeModule['composeFactoryPng']>[0]
) {
  if (!nativeModule?.composeFactoryPng) {
    throw new Error('当前安装包暂不支持工厂图合成，请重新安装最新开发包。');
  }

  return nativeModule.composeFactoryPng(input);
}
