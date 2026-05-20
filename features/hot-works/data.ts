import { unwrapApiResult } from '@/api';
import { popularDesignApi, popularDesignTagApi } from '@/api/modules';
import { extractRemoteArray, readRemoteId, readRemoteNumber, readRemoteString } from '@/utils/remote-data';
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
  brandLogo?: string;
  modelLabel: string;
  craftLabel: string;
  materialLabel: string;
  heatLabel: string;
  previewUri?: string;
  caseBackImageUri?: string;
  caseModelGlbUri?: string;
  backgroundTextureUri?: string;
  foregroundTextureUri?: string;
};

type RemotePopularDesignPayload = Partial<BizPopularDesignBeanVO> & Record<string, unknown>;
type RemotePopularDesignTagPayload = Partial<BizPopularDesignTagBeanVO> & Record<string, unknown>;

function mapRemotePopularDesign(input: RemotePopularDesignPayload): HotWorkItem | null {
  const id = readRemoteId(input, ['pkId', 'id']);
  const title = readRemoteString(input, ['tagName', 'printEffectName', 'modelName', 'brandName']);
  const heatRaw = readRemoteNumber(input, ['browseNum', 'viewNum', 'views', 'hotNum', 'heatNum']);

  if (!id) {
    return null;
  }

  const brandName = readRemoteString(input, ['brandName']) || undefined;
  const brandLogo = readRemoteString(input, ['brandLogo', 'logo', 'logoUrl']) || undefined;
  const modelName = readRemoteString(input, ['modelName']);
  const craftLabel = readRemoteString(input, ['printEffectName']);
  const materialLabel = readRemoteString(input, ['phoneCaseName']);
  const heatLabel = heatRaw !== undefined ? String(heatRaw) : '';
  const backgroundTextureUri = readRemoteString(input, ['backgroundTexture', 'backgroundTextureUri', 'backgroundImg']);
  const foregroundTextureUri = readRemoteString(input, ['foregroundTexture', 'foregroundTextureUri', 'foregroundImg']);
  const printImg1Uri = readRemoteString(input, ['printImg1']) || undefined;
  const printImg2Uri = readRemoteString(input, ['printImg2']) || undefined;

  return {
    id,
    title,
    categories: [heatLabel],
    brandName,
    brandLogo,
    modelLabel: modelName,
    craftLabel,
    materialLabel,
    heatLabel,
    previewUri: readRemoteString(input, ['showImg', 'printImg', 'printImg1', 'printImg2']) || undefined,
    caseBackImageUri:
      readRemoteString(input, [
        'caseBackImage',
        'caseBackImageUri',
        'caseBackImg',
        'phoneBackImage',
        'phoneBackImg',
        'baseImg',
        'baseImage',
      ]) || undefined,
    caseModelGlbUri:
      readRemoteString(input, [
        'caseModelGlb',
        'caseModelGlbUri',
        'caseGlb',
        'caseGlbUri',
        'modelGlb',
        'modelGlbUri',
        'modelLink3d',
        'phoneCaseLink3d',
        'caseLink3d',
        'link3d',
      ]) || undefined,
    backgroundTextureUri: backgroundTextureUri || (printImg2Uri ? printImg1Uri : undefined),
    foregroundTextureUri: foregroundTextureUri || printImg2Uri || printImg1Uri,
  };
}

function mapRemotePopularDesignTag(input: RemotePopularDesignTagPayload): HotWorkCategory | null {
  const id = readRemoteId(input, ['pkId', 'id']);
  const label = readRemoteString(input, ['tagName']);

  if (!id || !label) {
    return null;
  }

  return {
    id,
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
    .map((item) => mapRemotePopularDesignTag(item))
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
    .map((item) => mapRemotePopularDesign(item))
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

  const mapped = mapRemotePopularDesign(payload as RemotePopularDesignPayload);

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
