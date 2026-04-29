import { ApiError, unwrapApiResult } from '@/api';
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

const FALLBACK_BRANDS: { key: string; label: string }[] = [
  { key: 'apple', label: '苹果' },
  { key: 'huawei', label: '华为' },
  { key: 'xiaomi', label: '小米' },
  { key: 'oppo', label: 'OPPO' },
  { key: 'vivo', label: 'vivo' },
  { key: 'redmi', label: '红米' },
  { key: 'honor', label: '荣耀' },
  { key: 'samsung', label: '三星' },
  { key: 'meizu', label: '魅族' },
  { key: 'oneplus', label: '一加' },
  { key: 'realme', label: 'Realme' },
  { key: 'nubia', label: '努比亚' },
];

const FALLBACK_MODELS: Record<string, string[]> = {
  apple: [
    'iPhone 17 Pro Max',
    'iPhone 17 Pro',
    'iPhone 17',
    'iPhone 16 Pro Max',
    'iPhone 16 Pro',
    'iPhone 16 plus',
    'iPhone 16',
    'iPhone 15 Pro Max',
    'iPhone 15 Pro',
  ],
  huawei: ['Mate 70 Pro', 'Pura 70 Ultra', 'nova 13 Pro'],
  xiaomi: ['小米 15 Ultra', '小米 15 Pro', '小米 14'],
  oppo: ['Find X8 Ultra', 'Reno 13 Pro', 'A5 Pro'],
  vivo: ['X200 Pro', 'X Fold3', 'S20 Pro'],
  redmi: ['K80 Pro', 'Turbo 4', 'Note 14 Pro+'],
  honor: ['Magic 7 Pro', 'Magic V3', '荣耀 300 Pro'],
  samsung: ['Galaxy S25 Ultra', 'Galaxy Z Fold6', 'Galaxy A56'],
  meizu: ['魅族 21 Pro', '魅族 21', '魅蓝 20'],
  oneplus: ['一加 13', 'Ace 5 Pro', 'Ace 3V'],
  realme: ['GT 7 Pro', 'Neo 7', 'V60 Pro'],
  nubia: ['Z70 Ultra', '红魔 10 Pro', 'Flip 2'],
};

const FALLBACK_EFFECTS: Array<{
  key: string;
  label: string;
  intro: string;
  craftMode: CatalogEffect['craftMode'];
}> = [
  {
    key: 'double-cloud',
    label: '双层云悬浮',
    intro: '硬底软边二合一，手感舒适。全包边设计，抗震防摔，全包镜头保护。',
    craftMode: 'dual',
  },
  {
    key: 'single-layer',
    label: '单层图',
    intro: '画面更利落直观，适合极简排版、单图展示和轻视觉风格。',
    craftMode: 'single',
  },
];

const FALLBACK_MATERIALS: Array<{
  key: string;
  label: string;
  intro: string;
}> = [
  {
    key: 'glow-soft-shell',
    label: '琉光素肌壳',
    intro: '全包边设计，抗震防摔手感舒适，镜头全包保护，握持更细腻。',
  },
  {
    key: 'matte-yarn-shell',
    label: '素纱哑光壳',
    intro: '轻磨砂触感更克制，整体更低调耐看，适合日常和商务通勤风格。',
  },
];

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

function toApiId(value?: string) {
  if (!value || !/^\d+$/.test(value)) {
    return undefined;
  }

  const numeric = Number(value);
  return Number.isSafeInteger(numeric) ? numeric : value;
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
    sort: readNumber(input, ['sortNum', 'sort']),
  };
}

function getFallbackBrands() {
  return FALLBACK_BRANDS.map((brand, index) => ({
    key: brand.key,
    label: brand.label,
    sort: index + 1,
  })) satisfies CatalogBrand[];
}

function getFallbackModels(brand: CatalogBrand) {
  const byKey = FALLBACK_MODELS[brand.key] ?? [];
  const byLabelKey = FALLBACK_MODELS[normalizeKey(brand.label, 0)] ?? [];
  const source = byKey.length > 0 ? byKey : byLabelKey;

  return source.map((name, index) => ({
    id: `${brand.key}-${index + 1}`,
    brandId: brand.id,
    brandName: brand.label,
    name,
    sort: index + 1,
  })) satisfies CatalogModel[];
}

function getFallbackEffects() {
  return FALLBACK_EFFECTS.map((item, index) => ({
    key: item.key,
    label: item.label,
    intro: item.intro,
    craftMode: item.craftMode,
    previewImageUris: [],
    sort: index + 1,
  })) satisfies CatalogEffect[];
}

function getFallbackMaterials() {
  return FALLBACK_MATERIALS.map((item, index) => ({
    key: item.key,
    label: item.label,
    intro: item.intro,
    previewImageUris: [],
    sort: index + 1,
  })) satisfies CatalogMaterial[];
}

function shouldFallbackToLocal(error: unknown) {
  return error instanceof ApiError ? error.isNetworkError || error.isTimeout : false;
}

export async function listCatalogBrands() {
  try {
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

    return deduplicated.length > 0 ? deduplicated : getFallbackBrands();
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return getFallbackBrands();
    }

    throw error;
  }
}

export async function listCatalogModelsByBrand(brand: CatalogBrand) {
  try {
    const requestPayload: Record<string, unknown> = {
      isShow: 1,
      pageNum: 1,
      pageSize: 300,
    };
    const brandId = toApiId(brand.id);

    if (brandId !== undefined) {
      requestPayload.brandId = brandId;
    }

    const result = await modelApi.findAllBySearch({
      ...(requestPayload as any),
    });
    const payload = unwrapApiResult<unknown>(result, {
      allowEmpty: true,
      fallbackMessage: '加载机型列表失败。',
    });
    const rawModels = extractArrayPayload<RemoteModelPayload>(payload);
    const mapped = rawModels
      .map((item) => mapRemoteModel(item))
      .filter((item): item is CatalogModel => Boolean(item))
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

    return deduplicated.length > 0 ? deduplicated : getFallbackModels(brand);
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return getFallbackModels(brand);
    }

    throw error;
  }
}

export async function listCatalogEffects() {
  try {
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

    return deduplicated.length > 0 ? deduplicated : getFallbackEffects();
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return getFallbackEffects();
    }

    throw error;
  }
}

export async function listCatalogMaterials() {
  try {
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

    return deduplicated.length > 0 ? deduplicated : getFallbackMaterials();
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return getFallbackMaterials();
    }

    throw error;
  }
}
