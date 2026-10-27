import { getCatalogEffectById, getCatalogMaterialById } from '@/features/catalog';
import type { OrderProductSnapshot } from './types';

let quoteRequestSequence = 0;

const money = (value: number) => Math.round(value * 100);
const validPrice = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function hasOrderPriceChanged(previous: OrderProductSnapshot, latest: OrderProductSnapshot) {
  return money(previous.unitSalePrice) !== money(latest.unitSalePrice) ||
    money(previous.effectPrice ?? 0) !== money(latest.effectPrice ?? 0) ||
    money(previous.materialPrice ?? 0) !== money(latest.materialPrice ?? 0);
}

/** 必须完整取得两项报价；目录查询失败不能混合旧价继续支付。 */
export async function resolveLatestOrderProductPrices(base: OrderProductSnapshot): Promise<OrderProductSnapshot> {
  if (!base.effectId?.trim() || !base.materialId?.trim()) {
    throw new Error('商品信息不完整，请重新选择效果和材质');
  }
  const config = {
    params: { _quote: Date.now() + '-' + (++quoteRequestSequence) },
    headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
  };
  const [effect, material] = await Promise.all([
    getCatalogEffectById(base.effectId, undefined, config), getCatalogMaterialById(base.materialId, undefined, config),
  ]);
  const isRing = base.isRing;
  if (!effect || !material || !validPrice(effect.price) || !validPrice(material.casePrice) ||
    (isRing !== 0 && isRing !== 1) || (isRing === 1 && !validPrice(material.ringPrice))) {
    throw new Error('无法获取完整的最新价格，请稍后重试或重新选择商品规格');
  }
  const effectPrice = money(effect.price) / 100;
  const materialPrice = (money(material.casePrice) + (isRing === 1 ? money(material.ringPrice!) : 0)) / 100;
  const total = (money(effectPrice) + money(materialPrice)) / 100;
  return { ...base, effectPrice, materialBasePrice: material.casePrice,
    materialRingPrice: material.ringPrice, materialPrice, unitSalePrice: total, unitOriginalPrice: total };
}
