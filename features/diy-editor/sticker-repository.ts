import { unwrapApiResult } from '@/api';
import { stickerApi, stickerTypeApi } from '@/api/modules';
import type { BizStickerBeanVO, BizStickerTypeBeanVO } from '@/api/modules/openapi-types';
import {
  extractRemoteArray,
  normalizeRemoteHttpUrl,
  readRemoteId,
  readRemoteString,
} from '@/utils/remote-data';

import type { DiyStickerPreset } from './types';

type RemoteStickerPayload = Partial<BizStickerBeanVO> & Record<string, unknown>;
type RemoteStickerTypePayload = Partial<BizStickerTypeBeanVO> & Record<string, unknown>;

function normalizeStyleKey(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '');

  return normalized || '';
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
    .map((item) => {
      const id = readRemoteId(item, ['pkId', 'typeId', 'id']);
      const label = readRemoteString(item, ['typeName', 'name']);
      const imageUri = normalizeRemoteHttpUrl(
        readRemoteString(item, ['typeImg', 'imageUrl', 'img', 'url', 'fileUrl'])
      );

      if (!id || !label) {
        return null;
      }

      return { id, label, key: normalizeStyleKey(label) || `type-${id}`, imageUri };
    })
    .filter((item): item is { id: string; label: string; key: string; imageUri?: string } => Boolean(item));

  const mapped: DiyStickerPreset[] = [];

  for (const [typeIndex, typeEntry] of typeEntries.entries()) {
    const stickerResult = await stickerApi.findPageBySearch({
      pageNum: 1,
      pageSize: 200,
      stickerTypeId: typeEntry.id,
    });
    const stickerPayload = unwrapApiResult<unknown>(stickerResult, {
      allowEmpty: true,
      fallbackMessage: '加载贴纸失败。',
    });
    const styleLabel = typeEntry.label;
    const styleKey = typeEntry.key;
    const styleImageUri = typeEntry.imageUri;
    const stickerItems = extractRemoteArray<RemoteStickerPayload>(stickerPayload)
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

    mapped.push(...stickerItems);
  }

  return mapped;
}
