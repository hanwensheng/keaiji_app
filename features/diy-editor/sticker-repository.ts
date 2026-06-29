import { unwrapApiResult } from '@/api';
import { stickerApi, stickerTypeApi } from '@/api/modules';
import type { BizStickerBeanVO, BizStickerTypeBeanVO } from '@/api/modules/openapi-types';
import {
  prefetchModelUris,
  resolveCachedDeviceAssetUri,
} from '@/features/app-cache/model-cache';
import {
  extractRemoteArray,
  normalizeRemoteHttpUrl,
  readRemoteId,
  readRemoteString,
} from '@/utils/remote-data';

import type { DiyStickerPreset } from './types';

type RemoteStickerPayload = Partial<BizStickerBeanVO> & Record<string, unknown>;
type RemoteStickerTypePayload = Partial<BizStickerTypeBeanVO> & Record<string, unknown>;
type StickerStyleEntry = { id: string; label: string; key: string; imageUri?: string };

const STICKER_PAGE_SIZE = 200;
const STICKER_PREFETCH_LIMIT = 80;

function normalizeStyleKey(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '');

  return normalized || '';
}

async function listRemoteStickerPresetsByType(typeEntry: StickerStyleEntry, typeIndex: number) {
  const stickerResult = await stickerApi.findPageBySearch({
    pageNum: 1,
    pageSize: STICKER_PAGE_SIZE,
    stickerTypeId: typeEntry.id,
  });
  const stickerPayload = unwrapApiResult<unknown>(stickerResult, {
    allowEmpty: true,
    fallbackMessage: '加载贴纸失败。',
  });
  const styleLabel = typeEntry.label;
  const styleKey = typeEntry.key;
  const styleImageUri = typeEntry.imageUri;

  return extractRemoteArray<RemoteStickerPayload>(stickerPayload)
    .reduce<DiyStickerPreset[]>((items, item, index) => {
      const imageUri = normalizeRemoteHttpUrl(
        readRemoteString(item, ['stickerImage', 'imageUrl', 'img', 'url', 'fileUrl'])
      );

      if (!imageUri) {
        return items;
      }

      const label = readRemoteString(item, ['stickerName', 'name', 'stickerIntro']) || styleLabel;
      const remoteId = readRemoteId(item, ['pkId', 'stickerId', 'id']);

      items.push({
        key: `${styleKey}-${remoteId ?? `${typeIndex + 1}-${index + 1}`}`,
        styleKey,
        styleLabel,
        styleImageUri,
        label,
        imageUri,
        color: '#222222',
      });

      return items;
    }, []);
}

async function withCachedStickerPresetUris(presets: DiyStickerPreset[]) {
  const imageUris = Array.from(
    new Set(
      presets
        .flatMap((preset) => [preset.styleImageUri, preset.imageUri])
        .filter((uri): uri is string => Boolean(uri))
    )
  ).slice(0, STICKER_PREFETCH_LIMIT);

  void prefetchModelUris(imageUris, 'normal', 'image');

  const cachedUriPairs = await Promise.all(
    imageUris.map(async (uri) => [
      uri,
      await resolveCachedDeviceAssetUri(uri, { strategy: 'fast', priority: 'normal' }).catch(() => uri),
    ] as const)
  );
  const cachedUriMap = new Map(cachedUriPairs);

  return presets.map((preset) => ({
    ...preset,
    cachedStyleImageUri: preset.styleImageUri
      ? cachedUriMap.get(preset.styleImageUri) || preset.styleImageUri
      : undefined,
    cachedImageUri: cachedUriMap.get(preset.imageUri) || preset.imageUri,
  }));
}

export async function listRemoteStickerPresets() {
  const typeResult = await stickerTypeApi.findAllBySearch({
    pageNum: 1,
    pageSize: 100,
  });

  const typePayload = unwrapApiResult<unknown>(typeResult, {
    allowEmpty: true,
    fallbackMessage: '加载贴纸分类失败。',
  });

  const typeEntries = extractRemoteArray<RemoteStickerTypePayload>(typePayload)
    .reduce<StickerStyleEntry[]>((entries, item) => {
      const id = readRemoteId(item, ['pkId', 'typeId', 'id']);
      const label = readRemoteString(item, ['typeName', 'name']);
      const imageUri = normalizeRemoteHttpUrl(
        readRemoteString(item, ['typeImg', 'imageUrl', 'img', 'url', 'fileUrl'])
      );

      if (!id || !label) {
        return entries;
      }

      entries.push({ id, label, key: normalizeStyleKey(label) || `type-${id}`, imageUri });
      return entries;
    }, []);

  const groupedPresets = await Promise.all(
    typeEntries.map((typeEntry, typeIndex) => listRemoteStickerPresetsByType(typeEntry, typeIndex))
  );
  const mapped = groupedPresets.flat();

  return withCachedStickerPresetUris(mapped);
}
