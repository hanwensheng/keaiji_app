import { unwrapApiResult } from '@/api';
import { popularDesignApi, popularDesignTagApi } from '@/api/modules';
import { extractRemoteArray, readRemoteId, readRemoteString } from '@/utils/remote-data';
import type {
  BizPopularDesignBeanAO,
  BizPopularDesignBeanVO,
  BizPopularDesignTagBeanVO,
} from '@/api/modules/openapi-types';

export type HotWorkCategory = {
  id: string;
  label: string;
};

export type HotWorkTopic = string;

export type HotWorkItem = {
  id: string;
  title: string;
  categories: HotWorkTopic[];
  brandName?: string;
  modelLabel: string;
  craftLabel: string;
  materialLabel: string;
  heatLabel: string;
  previewUri?: string;
};

type RemotePopularDesignPayload = Partial<BizPopularDesignBeanVO> & Record<string, unknown>;
type RemotePopularDesignTagPayload = Partial<BizPopularDesignTagBeanVO> & Record<string, unknown>;

function mapRemotePopularDesign(input: RemotePopularDesignPayload, index: number): HotWorkItem | null {
  const title = readRemoteString(input, ['tagName', 'showImg', 'printEffectName', 'modelName', 'brandName']);

  if (!title) {
    return null;
  }

  const brandName = readRemoteString(input, ['brandName']) || undefined;
  const modelName = readRemoteString(input, ['modelName']) || '';
  const craftLabel = readRemoteString(input, ['printEffectName']) || '热门设计';
  const materialLabel = readRemoteString(input, ['phoneCaseName']) || '手机壳';
  const heatLabel = readRemoteString(input, ['tagName']) || '热门推荐';

  return {
    id: readRemoteId(input, ['pkId', 'id']) || `popular-${index + 1}`,
    title,
    categories: [heatLabel],
    brandName,
    modelLabel: modelName || '未命名型号',
    craftLabel,
    materialLabel,
    heatLabel,
    previewUri: readRemoteString(input, ['showImg', 'printImg1', 'printImg2', 'phoneCaseLink3d']) || undefined,
  };
}

function mapRemotePopularDesignTag(input: RemotePopularDesignTagPayload, index: number): HotWorkCategory | null {
  const label = readRemoteString(input, ['tagName']);

  if (!label) {
    return null;
  }

  return {
    id: readRemoteId(input, ['pkId', 'id']) || `tag-${index + 1}`,
    label,
  };
}

export async function listHotWorkCategories() {
  const result = await popularDesignTagApi.findAllBySearch({
    pageNum: 1,
    pageSize: 100,
    isShow: 1,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载热门作品标签失败。',
  });

  return extractRemoteArray<RemotePopularDesignTagPayload>(payload)
    .map((item, index) => mapRemotePopularDesignTag(item, index))
    .filter((item): item is HotWorkCategory => Boolean(item));
}

export async function listHotWorkItems(tagId?: string) {
  const query: BizPopularDesignBeanAO = {
    pageNum: 1,
    pageSize: 50,
    ...(tagId ? { tagId } : null),
  };

  const result = await popularDesignApi.findPageBySearch(query);
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载热门作品失败。',
  });

  return extractRemoteArray<RemotePopularDesignPayload>(payload)
    .map((item, index) => mapRemotePopularDesign(item, index))
    .filter((item): item is HotWorkItem => Boolean(item));
}

export async function getHotWorkDetailById(id: string, fallback?: HotWorkItem) {
  if (!id) {
    return fallback ?? null;
  }

  let payload: unknown;

  try {
    const result = await popularDesignApi.findById(id);
    payload = unwrapApiResult<unknown>(result, {
      allowEmpty: true,
      fallbackMessage: '加载作品详情失败。',
    });
  } catch {
    return fallback ?? null;
  }

  if (!payload || typeof payload !== 'object') {
    return fallback ?? null;
  }

  const mapped = mapRemotePopularDesign(payload as RemotePopularDesignPayload, 0);

  if (!mapped) {
    return fallback ?? null;
  }

  return {
    ...fallback,
    ...mapped,
    id: mapped.id || fallback?.id || id,
  };
}

export const HOT_WORK_CATEGORIES: HotWorkCategory[] = [];
export const HOT_WORK_ITEMS: HotWorkItem[] = [];
