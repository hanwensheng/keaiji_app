import { debugLog, unwrapApiResult } from '@/api';
import type { ApiRequestConfig } from '@/api/types';
import { brandApi, modelApi, phoneCaseApi, printEffectApi } from '@/api/modules';
import {
  extractRemoteArray,
  readRemoteId,
  readRemoteNumber,
  readRemoteString,
} from '@/utils/remote-data';
import type {
  BizBrandBeanVO,
  BizModelBeanVO,
  BizPhoneCaseBeanVO,
  BizPrintEffectBeanVO,
} from '@/api/modules/openapi-types';

import type {
  CatalogBrand,
  CatalogEffect,
  CatalogMaterial,
  CatalogModel,
  CatalogModelColorVariant,
} from './types';

type RemoteBrandPayload = Partial<BizBrandBeanVO> & Record<string, unknown>;
type RemoteModelPayload = Partial<BizModelBeanVO> & Record<string, unknown>;
type RemoteEffectPayload = Partial<BizPrintEffectBeanVO> & Record<string, unknown>;
type RemoteMaterialPayload = Partial<BizPhoneCaseBeanVO> & Record<string, unknown>;

let catalogBrandsPromise: Promise<CatalogBrand[]> | null = null;
let catalogEffectsPromise: Promise<CatalogEffect[]> | null = null;
let catalogMaterialsPromise: Promise<CatalogMaterial[]> | null = null;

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

function mapRemoteBrand(input: RemoteBrandPayload, index: number): CatalogBrand | null {
  const label = readRemoteString(input, ['brandName', 'name']);

  if (!label) {
    return null;
  }

  const id = readRemoteId(input, ['pkId', 'brandId', 'id']) || undefined;

  return {
    id,
    key: id || normalizeKey(label, index),
    label,
    logoUri: readRemoteString(input, ['brandLogo', 'logo', 'logoUrl']) || undefined,
    sort: readRemoteNumber(input, ['sortNum', 'sort']),
  };
}

function mapRemoteModelColorVariant(
  input: RemoteModelPayload,
  index: number
): CatalogModelColorVariant | null {
  const id = readRemoteId(input, ['pkId', 'id']) || undefined;
  const color = readRemoteString(input, ['modelColor']) || undefined;
  const baseImageUri = readRemoteString(input, ['modelImg']) || undefined;
  const maskImageUri = readRemoteString(input, ['modelEditImg']) || undefined;
  const modelGlbUri = readRemoteString(input, ['modelLink3d']) || undefined;

  if (!id || (!color && !baseImageUri && !maskImageUri && !modelGlbUri)) {
    return null;
  }

  return {
    id,
    color,
    baseImageUri,
    maskImageUri,
    modelGlbUri,
    sort: readRemoteNumber(input, ['sortNum', 'sort']) ?? index,
  };
}

function mapRemoteModel(input: RemoteModelPayload): CatalogModel | null {
  const name = readRemoteString(input, ['modelName', 'name']);

  if (!name) {
    return null;
  }

  const caseBaseImageUri =
    readRemoteString(input, ['modelImg', 'phoneCaseImg', 'phoneCaseImage', 'img']) || undefined;
  const caseBackImageUri =
    readRemoteString(input, [
      'modelImg',
      'caseBackImage',
      'caseBackImageUri',
      'caseBackImg',
      'phoneBackImage',
      'phoneBackImg',
      'baseImg',
      'baseImage',
      'modelBackImg',
    ]) || caseBaseImageUri;

  const mapped = {
    id: readRemoteId(input, ['pkId', 'modelId', 'id']) || undefined,
    brandId: readRemoteId(input, ['brandId']) || undefined,
    brandName: readRemoteString(input, ['brandName']) || undefined,
    modelAliases: readRemoteString(input, ['modelAlias'])
      ?.split(/[,，、;；\s]+/)
      .map((alias) => alias.trim())
      .filter(Boolean),
    name,
    colorVariants: extractRemoteArray<RemoteModelPayload>(input.modelImgList)
      .map((item, index) => mapRemoteModelColorVariant(item, index))
      .filter((item): item is CatalogModelColorVariant => Boolean(item))
      .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999)),
    iconUri: readRemoteString(input, ['modelImg', 'icon', 'img']) || undefined,
    caseBaseImageUri,
    caseBackImageUri,
    caseLineImageUri:
      readRemoteString(input, [
        'modelDrawImg',
        'modelDrawing',
        'caseLineImage',
        'caseLineImageUri',
        'caseLineImg',
        'lineImg',
        'lineImage',
        'outlineImg',
        'outlineImage',
        'phoneCaseLineImg',
        'phoneCaseSketchImg',
      ]) || undefined,
    caseKnifeImageUri: readRemoteString(input, ['modelCutterImg']) || undefined,
    caseKnifeRingImageUri: readRemoteString(input, ['modelCutterRingImg']) || undefined,
    caseRingImageUri: readRemoteString(input, ['modelRingImg']) || undefined,
    caseMaskImageUri:
      readRemoteString(input, [
        'modelEditImg',
        'caseMaskImage',
        'caseMaskImageUri',
        'caseMaskImg',
        'maskImg',
        'maskImage',
        'phoneCaseMaskImg',
      ]) || undefined,
    caseModelGlbUri:
      readRemoteString(input, [
        'modelLink3d',
        'caseModelGlb',
        'caseModelGlbUri',
        'caseGlb',
        'caseGlbUri',
        'modelGlb',
        'modelGlbUri',
        'phoneCaseLink3d',
        'caseLink3d',
        'link3d',
      ]) || undefined,
    isRing: readRemoteNumber(input, ['isRing']),
    isShow: readRemoteNumber(input, ['isShow']),
    sort: readRemoteNumber(input, ['sortNum', 'sort']),
  };

  debugLog('catalog', 'model assets mapped', {
    id: mapped.id,
    name: mapped.name,
    rawModelImg: readRemoteString(input, ['modelImg']) || undefined,
    rawModelEditImg: readRemoteString(input, ['modelEditImg']) || undefined,
    rawModelDrawImg: readRemoteString(input, ['modelDrawImg']) || undefined,
    rawModelCutterImg: readRemoteString(input, ['modelCutterImg']) || undefined,
    rawModelCutterRingImg: readRemoteString(input, ['modelCutterRingImg']) || undefined,
    rawModelRingImg: readRemoteString(input, ['modelRingImg']) || undefined,
    rawModelLink3d: readRemoteString(input, ['modelLink3d']) || undefined,
    caseBaseImageUri: mapped.caseBaseImageUri,
    caseBackImageUri: mapped.caseBackImageUri,
    caseRingImageUri: mapped.caseRingImageUri,
    caseMaskImageUri: mapped.caseMaskImageUri,
    caseModelGlbUri: mapped.caseModelGlbUri,
  });

  return mapped;
}

function mapRemoteEffect(input: RemoteEffectPayload, index: number): CatalogEffect | null {
  const label = readRemoteString(input, ['effectName', 'name']);

  if (!label) {
    return null;
  }

  const id = readRemoteId(input, ['pkId', 'effectId', 'id']) || undefined;
  const previewImageUris = Array.isArray(input.imgLinks)
    ? input.imgLinks.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  const modelLinks = Array.isArray(input.modelLinks)
    ? input.modelLinks.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];

  return {
    id,
    key: id || normalizeKey(label, index),
    label,
    intro: readRemoteString(input, ['effectIntro', 'intro']) || undefined,
    imageUri: readRemoteString(input, ['effectImg', 'img']) || undefined,
    effectModelGlbUri:
      readRemoteString(input, ['effectLink3d', 'effectModelGlb', 'effectModelGlbUri', 'link3d']) || undefined,
    modelLinks,
    previewImageUris,
    price: readRemoteNumber(input, ['effectPrice', 'price']),
    craftMode: inferCraftModeFromEffectLabel(label),
    sort: readRemoteNumber(input, ['sortNum', 'sort']),
  };
}

function mapRemoteMaterial(input: RemoteMaterialPayload, index: number): CatalogMaterial | null {
  const label = readRemoteString(input, ['caseName', 'name']);

  if (!label) {
    return null;
  }

  const id = readRemoteId(input, ['pkId', 'phoneCaseId', 'id']) || undefined;
  const previewImageUris = Array.isArray(input.imgLinks)
    ? input.imgLinks.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];

  return {
    id,
    key: id || normalizeKey(label, index),
    label,
    intro: readRemoteString(input, ['caseIntro', 'intro']) || undefined,
    imageUri: readRemoteString(input, ['caseImg', 'img']) || undefined,
    caseModelGlbUri:
      readRemoteString(input, [
        'caseLink3d',
        'caseModelGlb',
        'caseModelGlbUri',
        'caseGlb',
        'caseGlbUri',
        'phoneCaseLink3d',
        'link3d',
      ]) || undefined,
    previewImageUris,
    casePrice: readRemoteNumber(input, ['casePrice', 'price']),
    ringPrice: readRemoteNumber(input, ['ringPrice']),
    sort: readRemoteNumber(input, ['sortNum', 'sort']),
  };
}

async function fetchCatalogBrands() {
  const result = await brandApi.findAllBySearch({
    pageNum: 1,
    pageSize: 100,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载品牌列表失败。',
  });
  const mapped = extractRemoteArray<RemoteBrandPayload>(payload)
    .map((item, index) => mapRemoteBrand(item, index))
    .filter((item): item is CatalogBrand => Boolean(item))
    .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999));
  const deduplicated = Array.from(new Map(mapped.map((item) => [item.key, item])).values());

  return deduplicated;
}

export function listCatalogBrands() {
  if (!catalogBrandsPromise) {
    catalogBrandsPromise = fetchCatalogBrands().catch((error) => {
      catalogBrandsPromise = null;
      throw error;
    });
  }

  return catalogBrandsPromise;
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
  const rawModels = extractRemoteArray<RemoteModelPayload>(payload);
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

/**
 * 用于历史订单/我的设计的模型地址兜底。接口未提供单型号查询时，按品牌拉取后精确匹配 modelId。
 */
export async function findCatalogModelById(modelId?: string, brandId?: string) {
  const normalizedModelId = modelId?.trim();

  if (!normalizedModelId) {
    return null;
  }

  const brands = brandId?.trim()
    ? [{ id: brandId.trim() }]
    : (await listCatalogBrands()).map((brand) => ({ id: brand.id }));

  for (const brand of brands) {
    if (!brand.id) {
      continue;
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
    const matched = extractRemoteArray<RemoteModelPayload>(payload)
      .map((item) => mapRemoteModel(item))
      .find((item) => item?.id === normalizedModelId);

    if (matched) {
      return matched;
    }
  }

  return null;
}

async function fetchCatalogEffects() {
  const result = await printEffectApi.findAllBySearch({
    isShow: 1,
    pageNum: 1,
    pageSize: 100,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载效果列表失败。',
  });
  const mapped = extractRemoteArray<RemoteEffectPayload>(payload)
    .map((item, index) => mapRemoteEffect(item, index))
    .filter((item): item is CatalogEffect => Boolean(item))
    .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999));
  const deduplicated = Array.from(new Map(mapped.map((item) => [item.key, item])).values());

  return deduplicated;
}

export function listCatalogEffects() {
  if (!catalogEffectsPromise) {
    catalogEffectsPromise = fetchCatalogEffects().catch((error) => {
      catalogEffectsPromise = null;
      throw error;
    });
  }

  return catalogEffectsPromise;
}

export async function getCatalogEffectById(effectId: string, fallback?: CatalogEffect, config?: ApiRequestConfig) {
  if (!effectId) {
    return fallback ?? null;
  }

  let payload: unknown;

  try {
    const result = await printEffectApi.findById(effectId, config);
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

async function fetchCatalogMaterials() {
  const result = await phoneCaseApi.findAllBySearch({
    isShow: 1,
    pageNum: 1,
    pageSize: 100,
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载材质列表失败。',
  });
  const mapped = extractRemoteArray<RemoteMaterialPayload>(payload)
    .map((item, index) => mapRemoteMaterial(item, index))
    .filter((item): item is CatalogMaterial => Boolean(item))
    .sort((left, right) => (left.sort ?? 9999) - (right.sort ?? 9999));
  const deduplicated = Array.from(new Map(mapped.map((item) => [item.key, item])).values());

  return deduplicated;
}

export function listCatalogMaterials() {
  if (!catalogMaterialsPromise) {
    catalogMaterialsPromise = fetchCatalogMaterials().catch((error) => {
      catalogMaterialsPromise = null;
      throw error;
    });
  }

  return catalogMaterialsPromise;
}

export async function getCatalogMaterialById(materialId: string, fallback?: CatalogMaterial, config?: ApiRequestConfig) {
  if (!materialId) {
    return fallback ?? null;
  }

  let payload: unknown;

  try {
    const result = await phoneCaseApi.findById(materialId, config);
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
