import { prefetchDeviceModelAssets } from '@/features/app-cache/model-cache';
import { prefetchCatalogSelectionAssets } from '@/features/catalog/effect-model-prefetch';
import {
  listCatalogBrands,
  listCatalogModelsByBrand,
  type CatalogBrand,
  type CatalogModel,
  type CatalogModelColorVariant,
} from '@/features/catalog';
import type { DiyDraftColorVariant } from '@/features/diy/document/types';
import {
  createDiyDraft,
  setActiveDiyDraftId,
} from '@/features/diy/draft';
import { getCurrentDeviceIdentity } from './device-info';
import {
  getDeviceModelMatchKeys,
  normalizeDeviceBrandForMatch,
  resolveDeviceModelDisplayName,
} from '@/utils/normalize-device-model';

export type ResolvedSupportedDevice = {
  brand: CatalogBrand;
  model: CatalogModel;
};

/**
 * 将目录机型资源映射为草稿 product 字段。
 * modelImgList 颜色变体非空时，顶层单图字段默认取第一个变体(默认颜色)，
 * 旧的单图字段仅在无变体时兜底，行为与历史版本一致。
 */
export function buildModelDraftAssets(model: CatalogModel) {
  const colorVariants: DiyDraftColorVariant[] = (model.colorVariants ?? [])
    .filter((item): item is CatalogModelColorVariant & { id: string } => Boolean(item.id))
    .map((item) => ({
      id: item.id,
      color: item.color,
      baseImageUri: item.baseImageUri,
      maskImageUri: item.maskImageUri,
      modelGlbUri: item.modelGlbUri,
    }));
  const defaultVariant = colorVariants[0];

  return {
    colorVariants: colorVariants.length > 0 ? colorVariants : undefined,
    activeColorVariantId: defaultVariant?.id,
    caseBaseImageUri:
      defaultVariant?.baseImageUri ?? model.caseBaseImageUri ?? model.caseBackImageUri ?? model.iconUri,
    caseBackImageUri:
      defaultVariant?.baseImageUri ?? model.caseBackImageUri ?? model.caseBaseImageUri ?? model.iconUri,
    caseLineImageUri: model.caseLineImageUri,
    caseRingImageUri: model.caseRingImageUri,
    caseKnifeImageUri: model.caseKnifeImageUri,
    caseKnifeRingImageUri: model.caseKnifeRingImageUri,
    caseMaskImageUri: defaultVariant?.maskImageUri ?? model.caseMaskImageUri,
    caseModelGlbUri: defaultVariant?.modelGlbUri ?? model.caseModelGlbUri,
  };
}

function buildModelAssets(model: CatalogModel) {
  return buildModelDraftAssets(model);
}

export async function resolveSupportedDeviceByModel(deviceModel: string | null) {
  const deviceIdentity = await getCurrentDeviceIdentity();
  const normalizedDeviceBrand = normalizeDeviceBrandForMatch(deviceIdentity.brand);
  const detectedDeviceModel =
    resolveDeviceModelDisplayName([deviceModel, ...deviceIdentity.modelCandidates], {
      brand: deviceIdentity.brand,
    }) ??
    deviceModel ??
    deviceIdentity.modelCandidates[0] ??
    null;
  const preferredDeviceModelMatchKeys = getDeviceModelMatchKeys(detectedDeviceModel, {
    brand: deviceIdentity.brand,
  });
  const deviceModelMatchKeys = new Set<string>();

  [deviceModel, ...deviceIdentity.modelCandidates].forEach((candidate) => {
    getDeviceModelMatchKeys(candidate, { brand: deviceIdentity.brand }).forEach((matchKey) =>
      deviceModelMatchKeys.add(matchKey)
    );
  });

  if (deviceModelMatchKeys.size === 0) {
    return { status: 'not-detected' as const };
  }

  const nextBrands = await listCatalogBrands();
  const hasBrandCandidate = nextBrands.some((brand) => {
    const normalizedCatalogBrand = normalizeDeviceBrandForMatch(brand.label);
    return Boolean(normalizedDeviceBrand && normalizedCatalogBrand && normalizedCatalogBrand === normalizedDeviceBrand);
  });

  if (normalizedDeviceBrand && !hasBrandCandidate) {
    return {
      status: 'unsupported' as const,
      deviceBrand: deviceIdentity.brand,
      deviceModel: detectedDeviceModel,
    };
  }

  const candidateCatalogs: { brand: CatalogBrand; models: CatalogModel[] }[] = [];

  for (const brand of nextBrands) {
    const normalizedCatalogBrand = normalizeDeviceBrandForMatch(brand.label);

    if (
      normalizedDeviceBrand &&
      normalizedCatalogBrand &&
      normalizedCatalogBrand !== normalizedDeviceBrand
    ) {
      continue;
    }

    const models = await listCatalogModelsByBrand(brand);
    candidateCatalogs.push({ brand, models });
  }

  const findMatchedCatalogModel = (matchKeys: Set<string>) => {
    for (const { brand, models } of candidateCatalogs) {
      const matchedModel = models.find((model) =>
        [model.name, ...(model.modelAliases ?? [])].some((candidate) =>
          Array.from(getDeviceModelMatchKeys(candidate, { brand: brand.label })).some((matchKey) =>
            matchKeys.has(matchKey)
          )
        )
      );

      if (matchedModel) {
        return { brand, model: matchedModel };
      }
    }

    return null;
  };

  // 先使用已经结合子品牌消歧后的展示型号匹配整个目录。
  // 例如 alioth 同时属于 Redmi K40 与 POCO F3，不能让裸代号受目录顺序影响。
  const matched =
    findMatchedCatalogModel(preferredDeviceModelMatchKeys) ??
    findMatchedCatalogModel(deviceModelMatchKeys);

  if (matched) {
    return {
      status: 'supported' as const,
      matched,
    };
  }

  return {
    status: 'unsupported' as const,
    deviceBrand: deviceIdentity.brand,
    deviceModel: detectedDeviceModel,
  };
}

export async function createDraftFromSupportedDevice(brand: CatalogBrand, model: CatalogModel) {
  void prefetchDeviceModelAssets(model, 'normal');
  void prefetchCatalogSelectionAssets('normal');

  const modelAssets = buildModelAssets(model);
  const nextDraft = await createDiyDraft({
    brandId: brand.id,
    modelName: model.name,
    modelId: model.id,
    brandName: brand.label,
    brandLogoUri: brand.logoUri,
    ...modelAssets,
  });

  await setActiveDiyDraftId(nextDraft.draftId);

  return nextDraft;
}
