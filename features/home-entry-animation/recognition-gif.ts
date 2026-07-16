import { Asset } from 'expo-asset';
import { Image, type ImageSourcePropType } from 'react-native';

export const RECOGNITION_GIF_SOURCE = require('@/assets/images/home-device-recognition.gif');

const PRELOAD_RETRY_DELAY_MS = 500;

type RecognitionGifAsset = {
  source: ImageSourcePropType;
};

let recognitionGifPreloadTask: Promise<RecognitionGifAsset> | null = null;

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function resolveDeviceRecognitionGifAsset(): Promise<RecognitionGifAsset> {
  const asset = await Asset.fromModule(RECOGNITION_GIF_SOURCE).downloadAsync();
  const uri = asset.localUri ?? asset.uri;

  if (!uri) {
    throw new Error('Device recognition GIF has no native URI');
  }

  // The URI rendered on home must first pass through the native image pipeline.
  const prefetched = await Image.prefetch(uri);
  if (!prefetched) {
    throw new Error('Device recognition GIF native prefetch failed');
  }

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
      // Keep the first-launch gate open until native Image accepts the GIF URI.
    }
  }
}
