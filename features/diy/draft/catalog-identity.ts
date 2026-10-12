import { listCatalogBrands, listCatalogModelsByBrand } from '@/features/catalog';
import { normalizeDeviceModelForMatch } from '@/utils/normalize-device-model';

import { updateDraftProductSelection } from './session';
import type { DiyDraft } from '../document/types';

function normalizeBrandName(value?: string) {
  return value?.trim().toLowerCase() ?? '';
}

/**
 * 为旧草稿补齐订单保存所需的目录品牌、机型身份，不改动任何视觉资源或成图状态。
 */
export async function backfillDiyDraftCatalogIdentity(sourceDraft: DiyDraft) {
  if (
    sourceDraft.product.brandId &&
    sourceDraft.product.brandName?.trim() &&
    sourceDraft.product.modelId &&
    sourceDraft.product.modelName?.trim()
  ) {
    return sourceDraft;
  }

  try {
    const brands = await listCatalogBrands();
    const normalizedBrandName = normalizeBrandName(sourceDraft.product.brandName);
    const targetBrand = brands.find(
      (brand) =>
        (sourceDraft.product.brandId && brand.id === sourceDraft.product.brandId) ||
        (normalizedBrandName && normalizeBrandName(brand.label) === normalizedBrandName)
    );

    if (!targetBrand?.id) {
      return sourceDraft;
    }

    const models = await listCatalogModelsByBrand(targetBrand);
    const normalizedModelName = normalizeDeviceModelForMatch(sourceDraft.product.modelName ?? '');
    const targetModel = models.find(
      (model) =>
        (sourceDraft.product.modelId && model.id === sourceDraft.product.modelId) ||
        (normalizedModelName && normalizeDeviceModelForMatch(model.name) === normalizedModelName)
    );

    if (!targetModel?.id) {
      return sourceDraft;
    }

    const patchedDraft = await updateDraftProductSelection(sourceDraft.draftId, {
      brandId: targetBrand.id,
      brandName: targetBrand.label,
      brandLogoUri: sourceDraft.product.brandLogoUri ?? targetBrand.logoUri,
      modelId: targetModel.id,
      modelName: targetModel.name,
    });

    return patchedDraft ?? sourceDraft;
  } catch {
    return sourceDraft;
  }
}
