import { Asset } from 'expo-asset';

import { readFileText } from '@/utils/file-system';

const legalDocumentCache = new Map<number, Promise<string>>();

export function loadLegalMarkdown(assetModule: number) {
  const cached = legalDocumentCache.get(assetModule);

  if (cached) {
    return cached;
  }

  const promise = (async () => {
    const asset = Asset.fromModule(assetModule);
    await asset.downloadAsync();
    return readFileText(asset.localUri ?? asset.uri);
  })();

  legalDocumentCache.set(assetModule, promise);

  return promise;
}
