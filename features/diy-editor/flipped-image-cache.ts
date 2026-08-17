import { FlipType, SaveFormat, manipulateAsync } from 'expo-image-manipulator';

const flippedImagePromiseCache = new Map<string, Promise<string>>();

export function getDiyFlippedImageVariantKey(uri: string, flipX: boolean, flipY: boolean) {
  return `${uri}\u0000${flipX ? 1 : 0}${flipY ? 1 : 0}`;
}

/**
 * Android react-native-svg cannot reliably refresh an Image under negative scale.
 * Bake the discrete flip into a PNG once, then let SVG handle rotation only.
 */
export function resolveDiyFlippedImageUri(uri: string, flipX: boolean, flipY: boolean) {
  if (!uri || (!flipX && !flipY)) {
    return Promise.resolve(uri);
  }

  const cacheKey = getDiyFlippedImageVariantKey(uri, flipX, flipY);
  const cachedPromise = flippedImagePromiseCache.get(cacheKey);
  if (cachedPromise) {
    return cachedPromise;
  }

  const actions = [
    ...(flipX ? [{ flip: FlipType.Horizontal }] : []),
    ...(flipY ? [{ flip: FlipType.Vertical }] : []),
  ];
  const promise = manipulateAsync(uri, actions, {
    compress: 1,
    format: SaveFormat.PNG,
  })
    .then((result) => result.uri)
    .catch((error) => {
      flippedImagePromiseCache.delete(cacheKey);
      throw error;
    });

  flippedImagePromiseCache.set(cacheKey, promise);
  return promise;
}
