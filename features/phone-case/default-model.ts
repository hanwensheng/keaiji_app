import { Asset } from 'expo-asset';

// Metro assets are still loaded through require in React Native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const DEFAULT_PHONE_CASE_MODEL_ASSET = require('@/assets/models/iphone17promax-clean.glb');

let defaultPhoneCaseModelUriPromise: Promise<string> | null = null;

export function loadDefaultPhoneCaseModelUri() {
  if (!defaultPhoneCaseModelUriPromise) {
    defaultPhoneCaseModelUriPromise = (async () => {
      const asset = Asset.fromModule(DEFAULT_PHONE_CASE_MODEL_ASSET);
      await asset.downloadAsync();

      return asset.localUri ?? asset.uri;
    })();
  }

  return defaultPhoneCaseModelUriPromise;
}
