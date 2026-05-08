import { unwrapApiResult } from '@/api';
import { brandApi, modelApi, phoneCaseApi, printEffectApi } from '@/api/modules';
import type {
  BizBrandBeanVO,
  BizModelBeanVO,
  BizPhoneCaseBeanVO,
  BizPrintEffectBeanVO,
} from '@/api/modules/openapi-types';

import type { CatalogBrand, CatalogEffect, CatalogMaterial, CatalogModel } from './types';

type RemoteBrandPayload = Partial<BizBrandBeanVO> & Record<string, unknown>;
type RemoteModelPayload = Partial<BizModelBeanVO> & Record<string, unknown>;
type RemoteEffectPayload = Partial<BizPrintEffectBeanVO> & Record<string, unknown>;
type RemoteMaterialPayload = Partial<BizPhoneCaseBeanVO> & Record<string, unknown>;


function readString(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return '';
}

function readId(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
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

function normalizeKey(value: string, index: number) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '');

  return normalized || `brand-${index + 1}`;
}

function inferCraftModeFromEffectLabel(value: string) {
  return value.includes('双层') ? 'dual' : 'single';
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

function mapRemoteBrand(input: RemoteBrandPayload, index: number): CatalogBrand | null {
  const label = readString(input, ['brandName', 'name']);

  if (!label) {
    return null;
  }

  const id = readId(input, ['pkId', 'brandId', 'id']) || undefined;

  return {
    id,
    key: id || normalizeKey(label, index),
    label,
    logoUri: readString(input, ['brandLogo', 'logo', 'logoUrl']) || undefined,
    sort: readNumber(input, ['sortNum', 'sort']),
  };
}

function mapRemoteModel(input: RemoteModelPayload): CatalogModel | null {
  const name = readString(input, ['modelName', 'name']);

  if (!name) {
    return null;
  }

  return {
    id: readId(input, ['pkId', 'modelId', 'id']) || undefined,
    brandId: readId(input, ['brandId']) || undefined,
    brandName: readString(input, ['brandName']) || undefined,
    name,
    iconUri: readString(input, ['modelImg', 'icon', 'img']) || undefined,
    caseBaseImageUri: readString(input, ['modelImg', 'caseImg', 'phoneCaseImg', 'phoneCaseImage', 'img']) || undefined,
    isRing: readNumber(input, ['isRing']),
    isShow: readNumber(input, ['isShow']),
    sort: readNumber(input, ['sortNum', 'sort']),
  };
}

function mapRemoteEffect(input: RemoteEffectPayload, index: number): CatalogEffect | null {
  const label = readString(input, ['effectName', 'name']);

  if (!label) {
    return null;
  }

  const id = readId(input, ['pkId', 'effectId', 'id']) || undefined;
  const previewImageUris = Array.isArray(input.imgLinks)
    ? input.imgLinks.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];

  return {
    id,
    key: id || normalizeKey(label, index),
    label,
    intro: readString(input, ['effectIntro', 'intro']) || undefined,
    imageUri: readString(input, ['effectImg', 'img']) || undefined,
    previewImageUris,
    price: readNumber(input, ['effectPrice', 'price']),
    craftMode: inferCraftModeFromEffectLabel(label),
    sort: readNumber(input, ['sortNum', 'sort']),
  };
}

function mapRemoteMaterial(input: RemoteMaterialPayload, index: number): CatalogMaterial | null {
  const label = readString(input, ['caseName', 'name']);

  if (!label) {
    return null;
  }

  const id = readId(input, ['pkId', 'phoneCaseId', 'id']) || undefined;
  const previewImageUris = Array.isArray(input.imgLinks)
    ? input.imgLinks.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];

  return {
    id,
    key: id || normalizeKey(label, index),
    label,
    intro: readString(input, ['caseIntro', 'intro']) || undefined,
    imageUri: readString(input, ['caseImg', 'img']) || undefined,
    previewImageUris,
    casePrice: readNumber(input, ['casePrice', 'price']),
    ringPrice: readNumber(input, ['ringPrice']),
    sort: readNumber(input, ['sortNum', 'sort']),
  };
}

export async function listCatalogBrands() {
  const result = await brandApi.findAllBySearch({
    pageNum: 1,
    pageSize: 100,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载品牌列表失败。',
  });
  const mapped = extractArrayPayload<RemoteBrandPayload>(payload)
    .map((item, index) => mapRemoteBrand(item, index))
    .filter((item): item is CatalogBrand => Boolean(item))
    .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999));
  const deduplicated = Array.from(new Map(mapped.map((item) => [item.key, item])).values());

  return deduplicated;
}

export async function listCatalogModelsByBrand(brand: CatalogBrand) {
  if (!brand.id) {
    return [] as CatalogModel[];
  }

  const result = await modelApi.findAllBySearch({
    pageNum: 1,
    pageSize: 300,
    brandId: brand.id,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载机型列表失败。',
  });
  const rawModels = extractArrayPayload<RemoteModelPayload>(payload);
  const mapped = rawModels
    .map((item) => mapRemoteModel(item))
    .filter((item): item is CatalogModel => Boolean(item))
    .filter((item) => item.isShow === undefined || item.isShow === 1)
    .filter((item) => {
      if (brand.id && item.brandId) {
        return item.brandId === brand.id;
      }

      if (item.brandName && brand.label) {
        return item.brandName === brand.label;
      }

      return true;
    })
    .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999));
  const deduplicated = Array.from(new Map(mapped.map((item) => [item.name, item])).values());

  return deduplicated;
}

export async function listCatalogEffects() {
  const result = await printEffectApi.findAllBySearch({
    isShow: 1,
    pageNum: 1,
    pageSize: 100,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载效果列表失败。',
  });
  const mapped = extractArrayPayload<RemoteEffectPayload>(payload)
    .map((item, index) => mapRemoteEffect(item, index))
    .filter((item): item is CatalogEffect => Boolean(item))
    .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999));
  const deduplicated = Array.from(new Map(mapped.map((item) => [item.key, item])).values());

  return deduplicated;
}

export async function getCatalogEffectById(effectId: string, fallback?: CatalogEffect) {
  if (!effectId) {
    return fallback ?? null;
  }

  let payload: unknown;

  try {
    const result = await printEffectApi.findById(effectId);
    payload = unwrapApiResult<unknown>(result, {
      allowEmpty: true,
      fallbackMessage: '加载效果详情失败。',
    });
  } catch {
    return fallback ?? null;
  }

  if (!payload || typeof payload !== 'object') {
    return fallback ?? null;
  }

  const mapped = mapRemoteEffect(payload as RemoteEffectPayload, 0);

  if (!mapped) {
    return fallback ?? null;
  }

  return {
    ...fallback,
    ...mapped,
    id: mapped.id ?? fallback?.id ?? effectId,
    key: mapped.id ?? fallback?.key ?? effectId,
  };
}

export async function listCatalogMaterials() {
  const result = await phoneCaseApi.findAllBySearch({
    isShow: 1,
    pageNum: 1,
    pageSize: 100,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载材质列表失败。',
  });
  const mapped = extractArrayPayload<RemoteMaterialPayload>(payload)
    .map((item, index) => mapRemoteMaterial(item, index))
    .filter((item): item is CatalogMaterial => Boolean(item))
    .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999));
  const deduplicated = Array.from(new Map(mapped.map((item) => [item.key, item])).values());

  return deduplicated;
}

export async function getCatalogMaterialById(materialId: string, fallback?: CatalogMaterial) {
  if (!materialId) {
    return fallback ?? null;
  }

  let payload: unknown;

  try {
    const result = await phoneCaseApi.findById(materialId);
    payload = unwrapApiResult<unknown>(result, {
      allowEmpty: true,
      fallbackMessage: '加载材质详情失败。',
    });
  } catch {
    return fallback ?? null;
  }

  if (!payload || typeof payload !== 'object') {
    return fallback ?? null;
  }

  const mapped = mapRemoteMaterial(payload as RemoteMaterialPayload, 0);

  if (!mapped) {
    return fallback ?? null;
  }

  return {
    ...fallback,
    ...mapped,
    id: mapped.id ?? fallback?.id ?? materialId,
    key: mapped.id ?? fallback?.key ?? materialId,
  };
}
