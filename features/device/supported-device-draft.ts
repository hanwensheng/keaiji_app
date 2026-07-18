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
    const matchedModel = models.find((model) =>
      Array.from(getDeviceModelMatchKeys(model.name, { brand: brand.label })).some((matchKey) =>
        deviceModelMatchKeys.has(matchKey)
      )
    );

    if (matchedModel) {
      return {
        status: 'supported' as const,
        matched: {
          brand,
          model: matchedModel,
        },
      };
    }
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
