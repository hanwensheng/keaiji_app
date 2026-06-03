import { BackHandler, NativeModules, Platform } from 'react-native';

const nativeModule = NativeModules.KeaijiExitApp;

export function exitApp() {
  if (Platform.OS === 'ios' && nativeModule?.exitApp) {
    nativeModule.exitApp();
    return;
  }

  BackHandler.exitApp();
}

export default {
  exitApp,
};

