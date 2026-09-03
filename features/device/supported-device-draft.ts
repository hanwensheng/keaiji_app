import { prefetchDeviceModelAssets } from '@/features/app-cache/model-cache';
import { prefetchCatalogSelectionAssets } from '@/features/catalog/effect-model-prefetch';
import { listCatalogBrands, listCatalogModelsByBrand, type CatalogBrand, type CatalogModel } from '@/features/catalog';
import {
  createDiyDraft,
  setActiveDiyDraftId,
} from '@/features/diy-editor/repository';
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

function buildModelAssets(model: CatalogModel) {
  return {
    caseBaseImageUri: model.caseBaseImageUri ?? model.caseBackImageUri ?? model.iconUri,
    caseBackImageUri: model.caseBackImageUri ?? model.caseBaseImageUri ?? model.iconUri,
    caseLineImageUri: model.caseLineImageUri,
    caseRingImageUri: model.caseRingImageUri,
    caseKnifeImageUri: model.caseKnifeImageUri,
    caseKnifeRingImageUri: model.caseKnifeRingImageUri,
    caseMaskImageUri: model.caseMaskImageUri,
    caseModelGlbUri: model.caseModelGlbUri,
  };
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
        Array.from(getDeviceModelMatchKeys(model.name, { brand: brand.label })).some((matchKey) =>
          matchKeys.has(matchKey)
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
