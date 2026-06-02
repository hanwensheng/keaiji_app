import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

const legalDocumentCache = new Map<number, Promise<string>>();

export function loadLegalMarkdown(assetModule: number) {
  const cached = legalDocumentCache.get(assetModule);

  if (cached) {
    return cached;
  }

  const promise = (async () => {
    const asset = Asset.fromModule(assetModule);
    await asset.downloadAsync();
    const file = new File(asset.localUri ?? asset.uri);
    return file.text();
  })();

  legalDocumentCache.set(assetModule, promise);

  return promise;
}
