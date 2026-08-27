import { NativeModules } from 'react-native';

const nativeModule = NativeModules.KeaijiFactoryTiff;

export function composeFactoryPng(input) {
  if (!nativeModule?.composeFactoryPng) {
    return Promise.reject(
      new Error('当前安装包暂不支持工厂图合成，请重新安装最新开发包。')
    );
  }

  return nativeModule.composeFactoryPng(input);
}

export default {
  composeFactoryPng,
};
