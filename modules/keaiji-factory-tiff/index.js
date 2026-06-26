import { NativeModules } from 'react-native';

const nativeModule = NativeModules.KeaijiFactoryTiff;

export function generateFactoryTiff(input) {
  if (!nativeModule?.generateFactoryTiff) {
    return Promise.reject(
      new Error('当前安装包暂不支持工厂 TIFF 合成，请重新安装最新开发包。')
    );
  }

  return nativeModule.generateFactoryTiff(input);
}

export default {
  generateFactoryTiff,
};
