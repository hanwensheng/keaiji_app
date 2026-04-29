import { ApiError, unwrapApiResult } from '@/api';
import { stickerApi, stickerTypeApi } from '@/api/modules';
import type { BizStickerBeanVO, BizStickerTypeBeanVO } from '@/api/modules/openapi-types';

import type { DiyStickerPreset } from './types';

type RemoteStickerPayload = Partial<BizStickerBeanVO> & Record<string, unknown>;
type RemoteStickerTypePayload = Partial<BizStickerTypeBeanVO> & Record<string, unknown>;

function readString(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return '';
}

function readNumber(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }

  return undefined;
}

function normalizeStyleKey(value: string) {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-_]/g, '') || 'default'
  );
}

function shouldFallbackToLocal(error: unknown) {
  return error instanceof ApiError ? error.isNetworkError || error.isTimeout : false;
}

function extractArrayPayload<T extends Record<string, unknown>>(data: unknown) {
  if (Array.isArray(data)) {
    return data.filter((item): item is T => Boolean(item) && typeof item === 'object');
  }

  if (data && typeof data === 'object') {
    const container = data as Record<string, unknown>;
    const listCandidate = container.records ?? container.rows ?? container.items ?? container.list ?? container.data;

    if (Array.isArray(listCandidate)) {
      return listCandidate.filter((item): item is T => Boolean(item) && typeof item === 'object');
    }
  }

  return [] as T[];
}

export async function listRemoteStickerPresets() {
  try {
    const typeResult = await stickerTypeApi.findAllBySearch({
      pageNum: 1,
      pageSize: 100,
    });

    const typePayload = unwrapApiResult<unknown>(typeResult, {
      allowEmpty: true,
      fallbackMessage: '加载贴纸分类失败。',
    });

    const typeEntries = extractArrayPayload<RemoteStickerTypePayload>(typePayload)
      .map((item) => {
        const id = readNumber(item, ['pkId', 'typeId', 'id']);
        const label = readString(item, ['typeName', 'name']);

        if (typeof id !== 'number' || !label) {
          return null;
        }

        return { id, label };
      })
      .filter((item): item is { id: number; label: string } => Boolean(item));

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
      const styleKey = normalizeStyleKey(styleLabel);
      const stickerItems = extractArrayPayload<RemoteStickerPayload>(stickerPayload)
        .map((item, index) => {
          const label = readString(item, ['stickerImage', 'stickerName', 'stickerIntro', 'name']);
          if (!label) {
            return null;
          }

          return {
            key: `${styleKey}-${typeIndex + 1}-${index + 1}`,
            styleKey,
            styleLabel,
            label,
            color: '#222222',
          } satisfies DiyStickerPreset;
        })
        .filter((item): item is DiyStickerPreset => Boolean(item));

      mapped.push(...stickerItems);
    }

    return mapped;
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return [] as DiyStickerPreset[];
    }

    throw error;
  }
}
