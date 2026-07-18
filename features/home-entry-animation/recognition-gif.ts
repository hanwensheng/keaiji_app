import { Asset } from 'expo-asset';
import { Image, type ImageSourcePropType } from 'react-native';

export const RECOGNITION_GIF_SOURCE = require('@/assets/images/home-device-recognition.gif');

const PRELOAD_RETRY_DELAY_MS = 500;
const NATIVE_PREFETCH_TIMEOUT_MS = 1800;

type RecognitionGifAsset = {
  source: ImageSourcePropType;
};

let recognitionGifPreloadTask: Promise<RecognitionGifAsset> | null = null;

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function prewarmNativeImagePipeline(uri: string) {
  try {
    await Promise.race([Image.prefetch(uri), wait(NATIVE_PREFETCH_TIMEOUT_MS)]);
  } catch {
    // Rendering still has the final onLoad/onError gate; prewarm must not block launch.
  }
}

async function resolveDeviceRecognitionGifAsset(): Promise<RecognitionGifAsset> {
  const asset = await Asset.fromModule(RECOGNITION_GIF_SOURCE).downloadAsync();
  const uri = asset.localUri ?? asset.uri;

  if (!uri) {
    throw new Error('Device recognition GIF has no native URI');
  }

  // 首帧必须优先交给原生 Image；预热只优化后续解码，不能延迟用户看到 GIF。
  void prewarmNativeImagePipeline(uri);

  return { source: { uri } };
}

export function preloadDeviceRecognitionGif(): Promise<RecognitionGifAsset> {
  if (!recognitionGifPreloadTask) {
    recognitionGifPreloadTask = (async () => {
      while (true) {
        try {
          return await resolveDeviceRecognitionGifAsset();
        } catch {
          await wait(PRELOAD_RETRY_DELAY_MS);
        }
      }
    })();
  }

  return recognitionGifPreloadTask;
}

/** Re-check the actual native URI after Image reports a render failure. */
export async function retryDeviceRecognitionGif(): Promise<RecognitionGifAsset> {
  while (true) {
    await wait(PRELOAD_RETRY_DELAY_MS);

    try {
      return await resolveDeviceRecognitionGifAsset();
    } catch {
      // Keep retrying only when the bundled asset URI itself cannot be resolved.
    }
  }
}
