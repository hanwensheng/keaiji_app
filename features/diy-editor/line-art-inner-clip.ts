import { readFileBytes } from '@/utils/file-system';

import {
  detectDiyLineArtInnerClip,
  type DiyLineArtInnerClip,
} from './line-art-inner-clip-detection';
import { decodePngAlpha } from './png-alpha-decoder';

export type { DiyLineArtInnerClip } from './line-art-inner-clip-detection';

const clipCache = new Map<string, Promise<DiyLineArtInnerClip | undefined>>();

async function readLineArtBytes(uri: string) {
  if (/^(https?:)?\/\//i.test(uri)) {
    const response = await fetch(uri);

    if (!response.ok) {
      throw new Error(`line art request failed: ${response.status}`);
    }

    return new Uint8Array(await response.arrayBuffer());
  }

  return readFileBytes(uri);
}

export function resolveDiyLineArtInnerClip(uri?: string) {
  if (!uri) {
    return Promise.resolve(undefined);
  }

  const cached = clipCache.get(uri);
  if (cached) {
    return cached;
  }

  const pending = readLineArtBytes(uri)
    .then((bytes) => {
      const image = decodePngAlpha(bytes);
      return image ? detectDiyLineArtInnerClip(image) : undefined;
    })
    .catch(() => undefined);

  clipCache.set(uri, pending);
  return pending;
}
