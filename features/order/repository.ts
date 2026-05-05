import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { ApiError, debugLog, getAccessToken, unwrapApiResult } from '@/api';
import { orderApi, orderReviewApi, userRefundApplyApi } from '@/api/modules';
import type { OrdOrderBean, OrdOrderBeanAO, OrdOrderBeanVO } from '@/api/modules/openapi-types';
import { loadAccountProfile, normalizePhoneNumber } from '@/features/account';
import { loadDiyDraft, saveDiyDraft } from '@/features/diy-editor/repository';
import { uploadImageToRemote } from '@/features/app-cache/upload-repository';
import { parseWechatPayOptions, requestWechatPay } from '@/features/wechat';

import type {
  CreateOrderInput,
  OrderAddressSnapshot,
  OrderCouponSnapshot,
  OrderProductSnapshot,
  OrderRecord,
  OrderStatus,
  SubmitOrderReviewInput,
} from './types';

const ORDER_RECORDS_STORAGE_KEY = 'order.records.v1';

function debugOrder(label: string, payload?: unknown) {
  debugLog('order', label, payload);
}

function createOrderId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createOrderNo() {
  return `${Date.now()}${Math.floor(Math.random() * 9000 + 1000)}`;
}

function addMinutes(base: Date, minutes: number) {
  return new Date(base.getTime() + minutes * 60 * 1000).toISOString();
}

function normalizeAddress(address?: OrderAddressSnapshot | null): OrderAddressSnapshot | undefined {
  if (!address) {
    return undefined;
  }

  return {
    ...address,
    phone: normalizePhoneNumber(address.phone),
  };
}

function normalizeCoupon(coupon?: OrderCouponSnapshot | null): OrderCouponSnapshot | undefined {
  if (!coupon) {
    return undefined;
  }

  return {
    ...coupon,
    discountAmount: Number(coupon.discountAmount) || 0,
  };
}

function normalizeProduct(product: OrderProductSnapshot): OrderProductSnapshot {
  return {
    ...product,
    unitSalePrice: Number(product.unitSalePrice) || 0,
    unitOriginalPrice: Number(product.unitOriginalPrice) || 0,
  };
}

function normalizeOrderRecord(input: OrderRecord): OrderRecord {
  return {
    ...input,
    product: normalizeProduct(input.product),
    address: normalizeAddress(input.address),
    coupon: normalizeCoupon(input.coupon),
    quantity: Number(input.quantity) || 1,
    goodsAmount: Number(input.goodsAmount) || 0,
    shippingFee: Number(input.shippingFee) || 0,
    couponDiscount: Number(input.couponDiscount) || 0,
    payableAmount: Number(input.payableAmount) || 0,
    review: input.review
      ? {
          ...input.review,
          rating: Number(input.review.rating) || 0,
          tags: Array.isArray(input.review.tags) ? input.review.tags : [],
          imageUris: Array.isArray(input.review.imageUris) ? input.review.imageUris : [],
        }
      : undefined,
  };
}

function readString(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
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

function readBoolean(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'number') {
      return value !== 0;
    }

    if (typeof value === 'string') {
      if (value === 'true' || value === '1') {
        return true;
      }

      if (value === 'false' || value === '0') {
        return false;
      }
    }
  }

  return undefined;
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

  return undefined;
}

function readIsoTime(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      const timestamp = Date.parse(value);

      if (!Number.isNaN(timestamp)) {
        return new Date(timestamp).toISOString();
      }
    }
  }

  return undefined;
}

function inferOrderStatus(source: Record<string, unknown>): OrderStatus {
  const rawStatusText = readString(source, ['orderStatusName', 'statusName', 'orderStatusText', 'statusText', 'status']);
  const rawStatus = readNumber(source, ['orderStatus', 'status']);

  if (rawStatusText.includes('待付款') || rawStatusText.includes('未支付') || rawStatusText.includes('pending-payment')) {
    return 'pending-payment';
  }

  if (rawStatusText.includes('待发货') || rawStatusText.includes('定制中') || rawStatusText.includes('pending-shipment')) {
    return 'pending-shipment';
  }

  if (rawStatusText.includes('待收货') || rawStatusText.includes('运输中') || rawStatusText.includes('pending-receive')) {
    return 'pending-receive';
  }

  if (rawStatusText.includes('完成') || rawStatusText.includes('已签收') || rawStatusText.includes('completed')) {
    return 'completed';
  }

  if (rawStatusText.includes('取消') || rawStatusText.includes('cancelled')) {
    return 'cancelled';
  }

  if (
    rawStatusText.includes('退款') ||
    rawStatusText.includes('refund') ||
    rawStatusText.includes('退单')
  ) {
    return 'closed';
  }

  if (rawStatusText.includes('关闭') || rawStatusText.includes('closed')) {
    return 'closed';
  }

  if (rawStatus === 0 || rawStatus === 10) {
    return 'pending-payment';
  }

  if (rawStatus === 1 || rawStatus === 40) {
    return 'completed';
  }

  if (rawStatus === 2 || rawStatus === 70) {
    return 'closed';
  }

  if (rawStatus === 3 || rawStatus === 20) {
    return 'pending-shipment';
  }

  if (rawStatus === 4 || rawStatus === 30) {
    return 'pending-receive';
  }

  if (rawStatus === 5 || rawStatus === 50) {
    return 'cancelled';
  }

  if (rawStatus === 6 || rawStatus === 60) {
    return 'closed';
  }

  const completedAt = readIsoTime(source, ['completedAt', 'completeTime', 'finishTime']);
  const shippedAt = readIsoTime(source, ['shippedAt', 'sendTime', 'deliveryTime']);
  const paidAt = readIsoTime(source, ['paidAt', 'payTime']);

  if (completedAt) {
    return 'completed';
  }

  if (shippedAt) {
    return 'pending-receive';
  }

  if (paidAt) {
    return 'pending-shipment';
  }

  return 'pending-payment';
}

function resolveOrderSourceByPlatform() {
  if (Platform.OS === 'ios') {
    return 2;
  }

  return 1;
}

function splitAddress(addressText: string) {
  if (!addressText) {
    return {
      region: '',
      addressLine: '',
    };
  }

  const normalizedText = addressText.replace(/\s+/g, ' ').trim();
  const boundaryIndex = ['区', '县', '旗', '镇', '乡', '街道']
    .map((keyword) => normalizedText.indexOf(keyword))
    .filter((index) => index >= 0)
    .sort((left, right) => left - right)[0];

  if (boundaryIndex === undefined || (!normalizedText.includes('省') && !normalizedText.includes('市'))) {
    return {
      region: '',
      addressLine: normalizedText,
    };
  }

  return {
    region: normalizedText.slice(0, boundaryIndex + 1),
    addressLine: normalizedText.slice(boundaryIndex + 1).trim(),
  };
}

function extractRemoteOrderArray(payload: unknown) {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
  }

  if (!payload || typeof payload !== 'object') {
    return [] as Record<string, unknown>[];
  }

  const source = payload as Record<string, unknown>;
  const listCandidate = source.list ?? source.records ?? source.rows ?? source.items ?? source.data;

  if (!Array.isArray(listCandidate)) {
    return [] as Record<string, unknown>[];
  }

  return listCandidate.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
}

function mapRemoteOrder(raw: Record<string, unknown>): OrderRecord {
  const remoteId = readId(raw, ['pkId', 'id', 'orderId']);
  const orderNo = readString(raw, ['orderNo']) || createOrderNo();
  const orderId = remoteId || orderNo;
  const status = inferOrderStatus(raw);
  const quantity = readNumber(raw, ['quantity', 'goodsNum', 'num']) ?? 1;
  const goodsAmount = readNumber(raw, ['orderPrice', 'designPrice']) ?? 0;
  const payableAmount = readNumber(raw, ['payPrice']) ?? goodsAmount;
  const couponDiscount = readNumber(raw, ['couponPrice']) ?? 0;
  const addressText = readString(raw, ['address']);
  const parsedAddress = splitAddress(addressText);
  const recipientName = readString(raw, ['recipient', 'receiver', 'userName']);
  const recipientPhone = normalizePhoneNumber(readString(raw, ['recipientPhone', 'receiverPhone', 'phone']));
  const createdAt = readIsoTime(raw, ['createdAt', 'createTime', 'gmtCreate']) ?? new Date().toISOString();
  const updatedAt =
    readIsoTime(raw, ['updatedAt', 'updateTime', 'gmtModified', 'modifyTime']) ?? createdAt;
  const paidAt = readIsoTime(raw, ['paidAt', 'payTime']);
  const shippedAt = readIsoTime(raw, ['shippedAt', 'sendTime', 'deliveryTime']);
  const completedAt = readIsoTime(raw, ['completedAt', 'completeTime', 'finishTime']);
  const logisticsSigned = readBoolean(raw, ['logisticsSigned', 'isSigned', 'signStatus']) ?? status === 'completed';
  const isReview = readBoolean(raw, ['isReview']) ?? false;

  const review =
    isReview
      ? {
          rating: readNumber(raw, ['reviewRating', 'rating']) ?? 5,
          tags: readString(raw, ['reviewTag', 'tag'])
            .split(/[，,、]/)
            .map((item) => item.trim())
            .filter(Boolean),
          content: readString(raw, ['reviewContent', 'content']),
          anonymous: readBoolean(raw, ['reviewAnonymous', 'isAnonymous']) ?? false,
          createdAt: readIsoTime(raw, ['reviewCreatedAt', 'reviewTime']) ?? updatedAt,
        }
      : undefined;

  return normalizeOrderRecord({
    remoteId,
    orderId,
    orderNo,
    status,
    quantity,
    product: {
      previewUri: readString(raw, ['showImg', 'printImg', 'printImg1', 'printImg2']),
      modelName: readString(raw, ['modelName']) || '未命名机型',
      effectLabel: readString(raw, ['printEffectName']),
      materialLabel: readString(raw, ['phoneCaseName']),
      unitSalePrice: readNumber(raw, ['payPrice', 'orderPrice']) ?? 0,
      unitOriginalPrice: readNumber(raw, ['orderPrice']) ?? readNumber(raw, ['payPrice']) ?? 0,
    },
    address:
      addressText || recipientName || recipientPhone
        ? {
            id: readId(raw, ['addressId']),
            recipientName,
            phone: recipientPhone,
            region: parsedAddress.region,
            addressLine: parsedAddress.addressLine,
          }
        : undefined,
    coupon:
      couponDiscount > 0
        ? {
            id: readId(raw, ['couponId']) ?? `${orderNo}_coupon`,
            title: readString(raw, ['couponName']) || '优惠券',
            amountLabel: readString(raw, ['couponTypeName']) || '优惠',
            subtitle: readString(raw, ['couponDesc']) || '',
            expiryText: readString(raw, ['couponExpireTime']) || '',
            discountAmount: couponDiscount,
          }
        : undefined,
    goodsAmount,
    shippingFee: 0,
    couponDiscount,
    payableAmount,
    paymentMethod: 'wechat',
    paymentDeadlineAt: readIsoTime(raw, ['paymentDeadlineAt', 'expireTime', 'closeTime']),
    refundDeadlineAt: readIsoTime(raw, ['refundDeadlineAt', 'refundExpireTime']),
    estimatedDeliveryText: readString(raw, ['estimatedDeliveryText', 'deliveryTimeText']),
    logisticsSummary: readString(raw, ['logisticsSummary', 'logisticsStatus', 'orderStatusDesc']),
    logisticsDetail: readString(raw, ['logisticsDetail', 'logisticsInfo', 'courier', 'trackingNumber']),
    courier: readString(raw, ['courier', 'expressCompany', 'deliveryCompany']),
    trackingNumber: readString(raw, ['trackingNumber', 'trackingNo', 'expressNo', 'deliveryNo']),
    logisticsSigned,
    createdAt,
    paidAt,
    shippedAt,
    completedAt,
    updatedAt,
    review,
  });
}

function buildOptimisticOrder(input: CreateOrderInput, options?: { orderNo?: string; status?: OrderStatus }) {
  const now = new Date().toISOString();
  const goodsAmount = Number((input.product.unitSalePrice * input.quantity).toFixed(2));
  const couponDiscount = input.coupon?.discountAmount ?? 0;
  const payableAmount = Number((goodsAmount - couponDiscount).toFixed(2));
  const status = options?.status ?? 'pending-shipment';

  return normalizeOrderRecord({
    orderId: createOrderId('order'),
    orderNo: options?.orderNo ?? createOrderNo(),
    status,
    quantity: input.quantity,
    product: input.product,
    address: input.address,
    coupon: input.coupon,
    goodsAmount,
    shippingFee: 0,
    couponDiscount,
    payableAmount,
    paymentMethod: 'wechat',
    paymentDeadlineAt: status === 'pending-payment' ? addMinutes(new Date(), 15) : undefined,
    refundDeadlineAt: status === 'pending-shipment' ? addMinutes(new Date(), 120) : undefined,
    estimatedDeliveryText: status !== 'pending-payment' ? '预计3月22日(周日)配送' : undefined,
    logisticsSummary: status !== 'pending-payment' ? '定制中' : undefined,
    createdAt: now,
    paidAt: status === 'pending-shipment' ? now : undefined,
    updatedAt: now,
  });
}

async function readStoredOrderRecords() {
  const raw = await AsyncStorage.getItem(ORDER_RECORDS_STORAGE_KEY);

  if (!raw) {
    return [] as OrderRecord[];
  }

  try {
    const parsed = JSON.parse(raw) as OrderRecord[];

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.map(normalizeOrderRecord);
  } catch {
    return [];
  }
}

export async function saveOrderRecords(orders: OrderRecord[]) {
  await AsyncStorage.setItem(ORDER_RECORDS_STORAGE_KEY, JSON.stringify(orders));
  return orders;
}

export async function updateOrderRecords(updater: (current: OrderRecord[]) => OrderRecord[]) {
  const current = await readStoredOrderRecords();
  const next = updater(current).map(normalizeOrderRecord);
  await saveOrderRecords(next);
  return next;
}

async function resolveCurrentUserId() {
  const profile = await loadAccountProfile();

  return /^\d+$/.test(profile.userId) ? profile.userId : undefined;
}

async function fetchRemoteOrders(search: Partial<OrdOrderBeanAO> = {}) {
  const userId = await resolveCurrentUserId();
  const result = await orderApi.findPageBySearch({
    pageNum: search.pageNum ?? 1,
    pageSize: search.pageSize ?? 100,
    orderNo: search.orderNo,
    orderStatus: search.orderStatus,
    userId: search.userId ?? userId,
  });
  const data = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '获取订单列表失败。',
  });
  const list = extractRemoteOrderArray(data);

  return list.map((item) => mapRemoteOrder(item));
}

async function mergeOrdersIntoCache(nextOrders: OrderRecord[]) {
  const currentOrders = await readStoredOrderRecords();
  const byIdentity = new Map<string, OrderRecord>();

  for (const order of currentOrders) {
    byIdentity.set(order.orderId, order);
    byIdentity.set(order.orderNo, order);
  }

  for (const order of nextOrders) {
    byIdentity.set(order.orderId, order);
    byIdentity.set(order.orderNo, order);
  }

  const merged = Array.from(new Map(nextOrders.map((order) => [order.orderId, order])).values());

  for (const order of currentOrders) {
    if (!merged.some((item) => item.orderId === order.orderId || item.orderNo === order.orderNo)) {
      merged.push(order);
    }
  }

  await saveOrderRecords(merged);
  return merged;
}

async function refreshOrderByIdentity(order: OrderRecord) {
  try {
    const remoteId = toApiId(order.remoteId);

    if (remoteId !== undefined) {
      const result = await orderApi.findById(remoteId);
      const payload = unwrapApiResult<OrdOrderBean>(result, {
        fallbackMessage: '获取订单详情失败。',
      });

      if (payload && typeof payload === 'object') {
        const nextOrder = mapRemoteOrder(payload as unknown as Record<string, unknown>);
        await mergeOrdersIntoCache([nextOrder]);
        return nextOrder;
      }
    }

    const orders = await fetchRemoteOrders({
      orderNo: order.orderNo,
      pageSize: 20,
    });
    const nextOrder = orders.find((item) => item.orderNo === order.orderNo) ?? null;

    if (nextOrder) {
      await mergeOrdersIntoCache([nextOrder]);
    }

    return nextOrder;
  } catch {
    return null;
  }
}

export async function refreshOrderDetail(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;

  if (!currentOrder) {
    return null;
  }

  if (!getAccessToken()) {
    return currentOrder;
  }

  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (remoteIdentifier !== undefined) {
    const result = await orderApi.findById(remoteIdentifier);
    const payload = unwrapApiResult<OrdOrderBean>(result, {
      fallbackMessage: '获取订单详情失败。',
    });

    if (payload && typeof payload === 'object') {
      const nextOrder = mapRemoteOrder(payload as unknown as Record<string, unknown>);
      await mergeOrdersIntoCache([nextOrder]);
      return nextOrder;
    }
  }

  const refreshedOrder = await refreshOrderByIdentity(currentOrder);
  return refreshedOrder ?? currentOrder;
}

function shouldFallbackToLocal(error: unknown) {
  return error instanceof ApiError ? error.isNetworkError || error.isTimeout : false;
}

function resolveRemoteOrderIdentifier(order: OrderRecord | null) {
  if (!order) {
    return undefined;
  }

  if (order.remoteId) {
    return order.remoteId;
  }

  if (/^\d+$/.test(order.orderId)) {
    return order.orderId;
  }

  return undefined;
}

function toApiId(value?: string) {
  if (!value || !/^\d+$/.test(value)) {
    return undefined;
  }

  const numeric = Number(value);
  return Number.isSafeInteger(numeric) ? numeric : value;
}

function toNumericOrStringId(value?: string) {
  if (!value || !/^\d+$/.test(value)) {
    return undefined;
  }

  return value;
}

function toRemoteImageUri(uri?: string) {
  if (!uri) {
    return undefined;
  }

  const normalized = uri.trim();
  if (!normalized) {
    return undefined;
  }

  return normalized.startsWith('http://') || normalized.startsWith('https://') ? normalized : undefined;
}

async function uploadOrderReviewImages(input: SubmitOrderReviewInput) {
  const imageAssets = input.imageAssets ?? [];

  if (!imageAssets.length) {
    return [] as string[];
  }

  const uploadResults = await Promise.all(
    imageAssets.map((asset, index) =>
      uploadImageToRemote({
        uri: asset.uri,
        fileName: asset.fileName || `order-review-${index + 1}.jpg`,
        contentType: asset.mimeType || undefined,
      })
    )
  );

  return uploadResults.map((result) => result.showUrl);
}

function resolveIsRingFromDraft(input: CreateOrderInput, draft: Awaited<ReturnType<typeof loadDiyDraft>>) {
  const materialVariantKey = draft?.product.materialVariantKey?.trim().toLowerCase();
  const materialVariantLabel = draft?.product.materialVariantLabel?.trim() ?? '';
  const materialLabel = input.product.materialLabel?.trim() ?? draft?.product.materialLabel?.trim() ?? '';
  const joinedText = `${materialVariantLabel} ${materialLabel}`.toLowerCase();

  if (materialVariantKey === 'mag-safe') {
    return 1;
  }

  if (joinedText.includes('磁环') || joinedText.includes('magsafe')) {
    return 1;
  }

  return 0;
}

async function handleWechatPay(payload: unknown) {
  debugOrder('handle wechat pay payload', payload);

  if (Platform.OS === 'web') {
    throw new Error('Web 端不支持微信支付，请在 App 内完成支付。');
  }

  const payOptions = parseWechatPayOptions(payload);
  debugOrder('handle wechat pay parsed options', payOptions);

  if (!payOptions) {
    throw new Error('后端未返回微信支付参数，无法拉起真实支付。');
  }

  await requestWechatPay(payOptions);
}

async function buildRemoteCreatePayload(input: CreateOrderInput, orderNo: string): Promise<OrdOrderBean> {
  const goodsAmount = Number((input.product.unitSalePrice * input.quantity).toFixed(2));
  const payableAmount = goodsAmount;
  const draft = input.sourceDraftId ? await loadDiyDraft(input.sourceDraftId) : null;
  let previewUri =
    toRemoteImageUri(draft?.renderedPreviewRemoteUri) ??
    toRemoteImageUri(input.product.previewUri) ??
    toRemoteImageUri(draft?.renderedPreviewUri);

  const modelId = toNumericOrStringId(draft?.product.modelId);
  const brandId = toNumericOrStringId(draft?.product.brandId);
  const phoneCaseId = toNumericOrStringId(draft?.product.materialId);
  const printEffectId = toNumericOrStringId(draft?.product.effectId);
  const isRing = resolveIsRingFromDraft(input, draft);

  if (!previewUri && draft?.renderedPreviewUri) {
    const uploadResult = await uploadImageToRemote({
      uri: draft.renderedPreviewUri,
      fileName: `${draft.draftId || 'design'}-preview.png`,
      contentType: 'image/png',
    });

    previewUri = uploadResult.showUrl;
    draft.renderedPreviewRemoteUri = uploadResult.showUrl;
    draft.updatedAt = new Date().toISOString();
    await saveDiyDraft(draft);
  }

  return {
    address: `${input.address.region}${input.address.addressLine}`.trim(),
    brandId,
    brandName: draft?.product.brandName,
    designPrice: goodsAmount,
    modelId,
    modelName: input.product.modelName,
    isRing,
    orderNo,
    orderPrice: goodsAmount,
    orderSource: resolveOrderSourceByPlatform(),
    payPrice: payableAmount,
    phoneCaseId,
    phoneCaseName: input.product.materialLabel,
    phoneCasePrice: input.product.unitSalePrice,
    printEffectId,
    printEffectName: input.product.effectLabel,
    printEffectPrice: input.product.unitOriginalPrice,
    printImg: previewUri,
    printImg1: previewUri,
    printImg2: previewUri,
    recipient: input.address.recipientName,
    recipientPhone: normalizePhoneNumber(input.address.phone),
    showImg: previewUri,
  };
}

export async function loadOrderRecords() {
  const localOrders = await readStoredOrderRecords();

  if (!getAccessToken()) {
    return localOrders;
  }

  try {
    const remoteOrders = await fetchRemoteOrders();
    await saveOrderRecords(remoteOrders);
    return remoteOrders;
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return localOrders;
    }

    throw error;
  }
}

export async function createPaidOrder(input: CreateOrderInput) {
  // 一期联调不接优惠券，统一忽略本地优惠券输入，避免金额与后端口径不一致。
  const phaseOneInput: CreateOrderInput = {
    ...input,
    coupon: undefined,
  };

  if (!getAccessToken()) {
    throw new Error('请先登录后再下单。');
  }

  const orderNo = createOrderNo();
  const optimisticPendingOrder = buildOptimisticOrder(phaseOneInput, {
    orderNo,
    status: 'pending-payment',
  });

  const payload = await buildRemoteCreatePayload(phaseOneInput, orderNo);
  debugOrder('create order request payload', payload);
  const saveResult = await orderApi.save(payload);
  debugOrder('create order save result', saveResult);

  unwrapApiResult(saveResult, {
    allowEmpty: true,
    fallbackMessage: '创建订单失败。',
  });

  const savedOrder = (await refreshOrderByIdentity(optimisticPendingOrder)) ?? optimisticPendingOrder;
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(savedOrder));
  debugOrder('create order resolved remote identifier', {
    orderNo,
    remoteIdentifier,
    savedOrder,
  });

  if (remoteIdentifier === undefined) {
    throw new Error('订单主键缺失，无法发起支付。');
  }

  const payResult = await orderApi.pay(remoteIdentifier);
  debugOrder('create order pay result', payResult);

  const payPayload = unwrapApiResult<unknown>(payResult, {
    allowEmpty: true,
    fallbackMessage: '支付失败。',
  });
  await handleWechatPay(payPayload);

  const paidOrder = await refreshOrderByIdentity(savedOrder);
  debugOrder('create order refreshed paid order', paidOrder);

  if (!paidOrder) {
    throw new Error('支付完成，订单状态同步中，请稍后在订单列表查看。');
  }

  return paidOrder;
}

export async function payOrder(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;

  if (!currentOrder) {
    return null;
  }

  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));
  debugOrder('pay order start', {
    orderId,
    remoteIdentifier,
    currentOrder,
  });

  if (!getAccessToken()) {
    throw new Error('请先登录后再支付。');
  }

  if (remoteIdentifier === undefined) {
    throw new Error('当前订单缺少远端主键，无法发起真实支付。');
  }

  const result = await orderApi.pay(remoteIdentifier);
  debugOrder('pay order api result', result);

  const payPayload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '支付失败。',
  });
  await handleWechatPay(payPayload);

  const refreshedOrder = await refreshOrderByIdentity(currentOrder);
  debugOrder('pay order refreshed order', refreshedOrder);

  if (!refreshedOrder) {
    throw new Error('支付完成，订单状态同步中，请稍后刷新订单列表。');
  }

  return refreshedOrder;
}

export async function updateOrderAddress(orderId: string, address: OrderAddressSnapshot) {
  const now = new Date().toISOString();

  const nextOrders = await updateOrderRecords((current) =>
    current.map((order) =>
      order.orderId === orderId
        ? {
            ...order,
            address: normalizeAddress(address),
            updatedAt: now,
          }
        : order
    )
  );

  return nextOrders.find((order) => order.orderId === orderId) ?? null;
}

export async function cancelPendingPaymentOrder(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (currentOrder && getAccessToken() && remoteIdentifier !== undefined) {
    const result = await orderApi.cancel(remoteIdentifier);

    unwrapApiResult(result, {
      allowEmpty: true,
      fallbackMessage: '取消订单失败。',
    });

    const refreshedOrder = await refreshOrderByIdentity(currentOrder);

    if (refreshedOrder) {
      return refreshedOrder;
    }
  }

  const now = new Date().toISOString();

  const nextOrders = await updateOrderRecords((current) =>
    current.map((order) =>
      order.orderId === orderId
        ? {
            ...order,
            status: 'cancelled',
            paymentDeadlineAt: undefined,
            updatedAt: now,
          }
        : order
    )
  );

  return nextOrders.find((order) => order.orderId === orderId) ?? null;
}

export async function requestOrderRefund(orderId: string, reason = '申请退款') {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = resolveRemoteOrderIdentifier(currentOrder);

  if (currentOrder && getAccessToken() && remoteIdentifier && /^\d+$/.test(String(remoteIdentifier))) {
    const result = await userRefundApplyApi.save({
      orderId: toNumericOrStringId(String(remoteIdentifier)) as any,
      orderNo: currentOrder.orderNo,
      orderPrice: currentOrder.payableAmount,
      refundReason: reason,
    });

    unwrapApiResult(result, {
      allowEmpty: true,
      fallbackMessage: '退款申请失败。',
    });
  }

  const now = new Date().toISOString();

  const nextOrders = await updateOrderRecords((current) =>
    current.map((order) =>
      order.orderId === orderId
        ? {
            ...order,
            status: 'closed',
            refundDeadlineAt: undefined,
            updatedAt: now,
          }
        : order
    )
  );

  return nextOrders.find((order) => order.orderId === orderId) ?? null;
}

export async function confirmOrderReceived(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (currentOrder && getAccessToken() && remoteIdentifier !== undefined) {
    try {
      const result = await orderApi.confirmReceipt(remoteIdentifier);

      unwrapApiResult(result, {
        allowEmpty: true,
        fallbackMessage: '确认收货失败。',
      });

      const refreshedOrder = await refreshOrderByIdentity(currentOrder);

      if (refreshedOrder) {
        return refreshedOrder;
      }
    } catch (error) {
      if (!shouldFallbackToLocal(error)) {
        throw error;
      }
    }
  }

  const now = new Date().toISOString();

  const nextOrders = await updateOrderRecords((current) =>
    current.map((order) =>
      order.orderId === orderId
        ? {
            ...order,
            status: 'completed',
            logisticsSigned: true,
            completedAt: now,
            updatedAt: now,
          }
        : order
    )
  );

  return nextOrders.find((order) => order.orderId === orderId) ?? null;
}

export async function submitOrderReview(orderId: string, input: SubmitOrderReviewInput) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = resolveRemoteOrderIdentifier(currentOrder);
  const canSubmitRemoteReview =
    currentOrder && getAccessToken() && remoteIdentifier && /^\d+$/.test(String(remoteIdentifier));
  const imageUris = canSubmitRemoteReview
    ? await uploadOrderReviewImages(input)
    : input.imageAssets?.map((asset) => asset.uri) ?? [];

  if (canSubmitRemoteReview) {
    const result = await orderReviewApi.save({
      orderId: toNumericOrStringId(String(remoteIdentifier)) as any,
      rating: input.rating,
      tag: input.tags.join(','),
      content: input.content,
      isAnonymous: input.anonymous ? 1 : 0,
    });

    unwrapApiResult(result, {
      allowEmpty: true,
      fallbackMessage: '提交评价失败。',
    });
  }

  const now = new Date().toISOString();

  const nextOrders = await updateOrderRecords((current) =>
    current.map((order) =>
      order.orderId === orderId
        ? {
            ...order,
            status: 'completed',
            completedAt: order.completedAt ?? now,
            updatedAt: now,
            review: {
              rating: input.rating,
              tags: input.tags,
              content: input.content,
              anonymous: input.anonymous,
              imageUris,
              createdAt: now,
            },
          }
        : order
    )
  );

  return nextOrders.find((order) => order.orderId === orderId) ?? null;
}

export async function deleteOrder(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (currentOrder && getAccessToken() && remoteIdentifier !== undefined) {
    try {
      const result = await orderApi.deleteById(remoteIdentifier);

      unwrapApiResult(result, {
        allowEmpty: true,
        fallbackMessage: '删除订单失败。',
      });
    } catch (error) {
      if (!shouldFallbackToLocal(error)) {
        throw error;
      }
    }
  }

  return updateOrderRecords((current) => current.filter((order) => order.orderId !== orderId));
}
