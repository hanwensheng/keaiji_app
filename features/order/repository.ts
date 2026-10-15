import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { apiEnv, debugLog, getAccessToken, unwrapApiResult } from '@/api';
import { orderApi, orderReviewApi, userRefundApplyApi } from '@/api/modules';
import type { OrdOrderBean, OrdOrderBeanAO } from '@/api/modules/openapi-types';
import { getCurrentAccountStorageScope, normalizePhoneNumber } from '@/features/account/repository';
import { backfillDiyDraftCatalogIdentity } from '@/features/diy/draft/catalog-identity';
import { loadDiyDraft, saveDiyDraft } from '@/features/diy/draft';
import type { DiyCraftMode, DiyDraft } from '@/features/diy/document/types';
import { ensureFactoryCompositeForDraft, resolveKnifeFallbackAssetUri } from '@/features/factory-composite';
import { uploadImageToRemote } from '@/features/app-cache/upload-repository';
import { getCachedGeneralSetting } from '@/features/general-setting/repository';
import {
  isWechatPayPendingConfirmationError,
  parseWechatPayOptions,
  requestWechatPay,
} from '@/features/wechat';
import {
  extractRemoteArray,
  normalizeRemoteHttpUrl,
  readRemoteBoolean,
  readRemoteId,
  readRemoteIsoTime,
  readRemoteNumber,
  readRemoteString,
  toSafeRemoteNumber,
} from '@/utils/remote-data';

import type {
  CreateOrderInput,
  OrderAddressSnapshot,
  OrderCouponSnapshot,
  OrderExpressTrace,
  OrderProductSnapshot,
  OrderRecord,
  OrderStatus,
  OrderStatusCounts,
  SubmitOrderReviewInput,
} from './types';
import { isPaymentConfirmedOrderStatus } from './display-status';
import { resolveOrderPaymentDeadlineAt } from './payment-deadline';

const ORDER_RECORDS_STORAGE_KEY = 'order.records.v1';
const ORDER_REFUND_WINDOW_HOURS = 2;
const ORDER_PAYMENT_CONFIRMATION_RETRY_DELAYS_MS = [0, 600, 1200, 2000, 3000] as const;
const ORDER_CANCELLATION_CONFIRMATION_RETRY_DELAYS_MS = [0, 300, 700, 1200] as const;
const DEVELOPMENT_ORDER_MOCK_ENABLED = Platform.OS === 'web';
const DEVELOPMENT_ORDER_MOCK_IMAGE =
  'https://chinapass.oss-cn-beijing.aliyuncs.com/country/1760523902752_%E6%B5%8B%E8%AF%95%E5%9B%BE%E7%89%87.jpg';
const ORDER_RECORD_LISTENERS = new Set<(order: OrderRecord) => void>();
const RECENT_WECHAT_PAYMENT_CANCELS = new Map<string, number>();

export function subscribeToOrderRecordUpdates(listener: (order: OrderRecord) => void) {
  ORDER_RECORD_LISTENERS.add(listener);

  return () => {
    ORDER_RECORD_LISTENERS.delete(listener);
  };
}

function notifyOrderRecordUpdated(order: OrderRecord) {
  ORDER_RECORD_LISTENERS.forEach((listener) => listener(order));
}

export class PendingPaymentOrderError extends Error {
  readonly orderId: string;
  readonly paymentCanceled: boolean;

  constructor(
    orderId: string,
    options: { paymentCanceled?: boolean; message?: string } = {}
  ) {
    const { paymentCanceled = false, message } = options;
    super(message);
    this.message =
      message ??
      (paymentCanceled
        ? '支付已取消，订单已保留，可稍后继续支付。'
        : '支付结果确认中，请稍后在订单中查看支付状态。');
    this.name = 'PendingPaymentOrderError';
    this.orderId = orderId;
    this.paymentCanceled = paymentCanceled;
  }
}

export function isPendingPaymentOrderError(error: unknown): error is PendingPaymentOrderError {
  return error instanceof PendingPaymentOrderError;
}

export function canUpdateOrderAddress(order: Pick<OrderRecord, 'status' | 'addressUpdateNum'>) {
  return (
    canOpenOrderAddressEditor(order) &&
    (order.addressUpdateNum ?? 0) < 1
  );
}

/** Pending orders keep an entry point so a consumed quota can explain why it is unavailable. */
export function canOpenOrderAddressEditor(order: Pick<OrderRecord, 'status'>) {
  return order.status === 'pending-payment' || order.status === 'pending-shipment';
}

function isWechatPayCanceled(error: unknown) {
  return error instanceof Error && /用户已取消操作|支付已取消/u.test(error.message);
}

function shouldKeepOrderPendingAfterWechatError(error: unknown) {
  return isWechatPayPendingConfirmationError(error) || isWechatPayCanceled(error);
}

function debugOrder(label: string, payload?: unknown) {
  debugLog('order', label, payload);
}

async function getScopedOrderStorageKey() {
  const scope = await getCurrentAccountStorageScope();
  return `${ORDER_RECORDS_STORAGE_KEY}:${scope}`;
}

function toSafeNumber(value: unknown, fallback = 0) {
  return toSafeRemoteNumber(value, fallback);
}

function resolveRefundDeadlineAt(paidAt?: string, refundDeadlineAt?: string) {
  if (refundDeadlineAt) {
    const refundDeadlineTimestamp = Date.parse(refundDeadlineAt);

    if (!Number.isNaN(refundDeadlineTimestamp)) {
      return new Date(refundDeadlineTimestamp).toISOString();
    }
  }

  if (!paidAt) {
    return undefined;
  }

  const paidAtTimestamp = Date.parse(paidAt);

  if (Number.isNaN(paidAtTimestamp)) {
    return undefined;
  }

  return new Date(paidAtTimestamp + ORDER_REFUND_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
}

async function wait(ms: number) {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function createOrderNo() {
  return `${Date.now()}${Math.floor(Math.random() * 9000 + 1000)}`;
}

function formatMockDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');

  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  ].join(' ');
}

function buildDevelopmentMockRemoteOrders() {
  const now = new Date();
  const createAt = (offsetMs: number) => formatMockDateTime(new Date(now.getTime() + offsetMs));
  const baseOrder = {
    address: '北京市 北京市 朝阳区 app联调1777469188045 朝阳路88号',
    brandId: '287048513764241410',
    brandName: '测试品牌11',
    couponId: null,
    couponPrice: null,
    couponType: null,
    designPrice: 199.99,
    gmtModified: createAt(-10 * 60 * 1000),
    isDelete: '0',
    isReview: '0',
    isRing: null,
    modelId: '294911310921551873',
    modelName: 'iPhone 17 promax',
    orderSource: '1',
    payCurrency: 'CNY',
    payPrice: 169,
    phoneCaseId: '287322944013144066',
    phoneCaseName: '素肌壳质感高级',
    phoneCasePrice: 30,
    printEffectId: '287051206910062594',
    printEffectName: '双层图立体高级',
    printEffectPrice: 169.99,
    printImg1: DEVELOPMENT_ORDER_MOCK_IMAGE,
    printImg2: DEVELOPMENT_ORDER_MOCK_IMAGE,
    recipient: '联调测试',
    recipientPhone: '13100000001',
    showImg: DEVELOPMENT_ORDER_MOCK_IMAGE,
    userEmail: '1',
    userId: '2',
    userImg: DEVELOPMENT_ORDER_MOCK_IMAGE,
    userName: '测试2_联调1777470892990',
  } satisfies Record<string, unknown>;

  const buildOrder = (suffix: string, overrides: Record<string, unknown>) => ({
    ...baseOrder,
    pkId: `mock-order-${suffix}`,
    orderNo: `MOCK20260611${suffix}`,
    gmtCreate: createAt(-3 * 24 * 60 * 60 * 1000),
    orderPrice: 199.99,
    ...overrides,
  });

  return [
    buildOrder('0001', {
      orderStatus: '0',
      payStatus: '0',
      gmtCreate: createAt(-20 * 60 * 1000),
      gmtModified: createAt(-10 * 60 * 1000),
      closeTime: createAt(45 * 60 * 1000),
      phoneCaseName: '透明磁吸壳',
      phoneCasePrice: 39,
      printEffectName: '高清亮面',
      printEffectPrice: 160.99,
      orderPrice: 199.99,
      payPrice: 199.99,
      recipient: '待付款用户',
      recipientPhone: '13100000002',
    }),
    buildOrder('0002', {
      orderStatus: '3',
      payStatus: '1',
      gmtCreate: createAt(-90 * 60 * 1000),
      gmtModified: createAt(-35 * 60 * 1000),
      payTime: createAt(-35 * 60 * 1000),
      logisticsSummary: '商品正在定制中，请耐心等待发货',
      deliveryTimeText: '预计今晚完成生产',
      recipient: '待发货用户',
      recipientPhone: '13100000003',
    }),
    buildOrder('0003', {
      orderStatus: '4',
      payStatus: '1',
      gmtCreate: createAt(-3 * 24 * 60 * 60 * 1000),
      gmtModified: createAt(-3 * 60 * 60 * 1000),
      payTime: createAt(-3 * 24 * 60 * 60 * 1000 + 2 * 60 * 1000),
      sendTime: createAt(-28 * 60 * 60 * 1000),
      courier: '顺丰速运',
      trackingNumber: 'SF1234567890',
      logisticsSummary: '运输中',
      logisticsDetail: '【金华市】已离开浙江义乌分拨交付中心;发往辽宁沈阳',
      deliveryTimeText: '预计明天送达',
      recipient: '待收货用户',
      recipientPhone: '13100000004',
    }),
    buildOrder('0004', {
      orderStatus: '1',
      payStatus: '1',
      gmtCreate: createAt(-8 * 24 * 60 * 60 * 1000),
      gmtModified: createAt(-2 * 24 * 60 * 60 * 1000),
      payTime: createAt(-8 * 24 * 60 * 60 * 1000 + 5 * 60 * 1000),
      sendTime: createAt(-6 * 24 * 60 * 60 * 1000),
      finishTime: createAt(-2 * 24 * 60 * 60 * 1000),
      courier: '京东快递',
      trackingNumber: 'JD9876543210',
      logisticsSummary: '已签收',
      logisticsDetail: '【沈阳市】快件已签收，签收人：本人',
      deliveryTimeText: '已签收',
      recipient: '已完成用户',
      recipientPhone: '13100000005',
    }),
    buildOrder('0005', {
      orderStatus: '5',
      payStatus: '0',
      gmtCreate: createAt(-26 * 60 * 60 * 1000),
      gmtModified: createAt(-25 * 60 * 60 * 1000),
      cancelTime: createAt(-25 * 60 * 60 * 1000),
      logisticsSummary: '订单已取消',
      recipient: '已取消用户',
      recipientPhone: '13100000006',
    }),
    buildOrder('0006', {
      orderStatus: '6',
      payStatus: '1',
      gmtCreate: createAt(-4 * 24 * 60 * 60 * 1000),
      gmtModified: createAt(-18 * 60 * 60 * 1000),
      payTime: createAt(-4 * 24 * 60 * 60 * 1000 + 8 * 60 * 1000),
      refundTime: createAt(-18 * 60 * 60 * 1000),
      logisticsSummary: '退款中',
      logisticsDetail: '退款申请已提交，平台审核中',
      recipient: '退款中用户',
      recipientPhone: '13100000007',
    }),
    buildOrder('0007', {
      orderStatus: '2',
      payStatus: '1',
      gmtCreate: createAt(-10 * 24 * 60 * 60 * 1000),
      gmtModified: createAt(-7 * 24 * 60 * 60 * 1000),
      payTime: createAt(-10 * 24 * 60 * 60 * 1000 + 5 * 60 * 1000),
      refundTime: createAt(-8 * 24 * 60 * 60 * 1000),
      closeTime: createAt(-7 * 24 * 60 * 60 * 1000),
      logisticsSummary: '已退款',
      logisticsDetail: '退款已原路退回',
      recipient: '已退款用户',
      recipientPhone: '13100000008',
    }),
    buildOrder('0008', {
      orderStatus: '7',
      payStatus: '0',
      gmtCreate: '2026-04-30 00:03:24',
      gmtModified: '2026-04-30 00:03:24',
      closeTime: '2026-06-04 11:30:18',
      finishTime: '2026-06-04 11:30:18',
      modelName: '111',
      brandName: '测试品牌11',
      phoneCaseName: '111',
      phoneCasePrice: 10,
      printEffectName: '测试效果11',
      printEffectPrice: 66,
      orderPrice: 199.99,
      payPrice: 199.99,
      recipient: '联调测试',
      recipientPhone: '13100000001',
      logisticsSummary: '交易关闭',
    }),
  ];
}

function injectDevelopmentMockOrders(remoteOrders: OrderRecord[]) {
  if (!DEVELOPMENT_ORDER_MOCK_ENABLED) {
    return remoteOrders;
  }

  const mockOrders = buildDevelopmentMockRemoteOrders().map((item) => mapRemoteOrder(item));
  const merged = new Map<string, OrderRecord>();

  for (const order of mockOrders) {
    merged.set(order.orderId, order);
  }

  for (const order of remoteOrders) {
    merged.set(order.orderId, order);
  }

  return Array.from(merged.values()).sort((left, right) => {
    const rightTimestamp = Date.parse(right.updatedAt || right.createdAt);
    const leftTimestamp = Date.parse(left.updatedAt || left.createdAt);

    return (Number.isNaN(rightTimestamp) ? 0 : rightTimestamp) - (Number.isNaN(leftTimestamp) ? 0 : leftTimestamp);
  });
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
    discountAmount: toSafeNumber(coupon.discountAmount),
  };
}

function normalizeProduct(product: OrderProductSnapshot): OrderProductSnapshot {
  return {
    ...product,
    modelName: product.modelName?.trim() || '未命名机型',
    unitSalePrice: toSafeNumber(product.unitSalePrice),
    unitOriginalPrice: toSafeNumber(product.unitOriginalPrice),
  };
}

function hasProductText(value?: string) {
  return Boolean(value?.trim());
}

/**
 * 订单列表/详情接口不会稳定回传模型与设计素材字段。
 * 本地已保存的快照包含下单时上传后的资源地址，远端刷新时只能补缺，不能将其覆盖掉。
 */
function mergeOrderProductSnapshot(
  remoteProduct: OrderProductSnapshot,
  savedProduct?: OrderProductSnapshot
): OrderProductSnapshot {
  if (!savedProduct) {
    return remoteProduct;
  }

  return {
    ...remoteProduct,
    draftId: remoteProduct.draftId ?? savedProduct.draftId,
    brandId: remoteProduct.brandId ?? savedProduct.brandId,
    brandName: hasProductText(remoteProduct.brandName) ? remoteProduct.brandName : savedProduct.brandName,
    modelId: remoteProduct.modelId ?? savedProduct.modelId,
    modelName:
      hasProductText(remoteProduct.modelName) && remoteProduct.modelName !== '未命名机型'
        ? remoteProduct.modelName
        : savedProduct.modelName,
    previewUri: remoteProduct.previewUri ?? savedProduct.previewUri,
    caseBackImageUri: remoteProduct.caseBackImageUri ?? savedProduct.caseBackImageUri,
    caseMaterialImageUri: remoteProduct.caseMaterialImageUri ?? savedProduct.caseMaterialImageUri,
    caseMaskImageUri: remoteProduct.caseMaskImageUri ?? savedProduct.caseMaskImageUri,
    caseModelGlbUri: remoteProduct.caseModelGlbUri ?? savedProduct.caseModelGlbUri,
    showModelUri: remoteProduct.showModelUri ?? savedProduct.showModelUri,
    backgroundTextureUri: remoteProduct.backgroundTextureUri ?? savedProduct.backgroundTextureUri,
    backgroundLayerOpacity: remoteProduct.backgroundLayerOpacity ?? savedProduct.backgroundLayerOpacity,
    foregroundTextureUri: remoteProduct.foregroundTextureUri ?? savedProduct.foregroundTextureUri,
    // 远端刷新不回传定位图字段,以本地快照为准(缺失不覆盖已保存值)。
    caseKnifeImageUri: remoteProduct.caseKnifeImageUri ?? savedProduct.caseKnifeImageUri,
    caseKnifeRingImageUri: remoteProduct.caseKnifeRingImageUri ?? savedProduct.caseKnifeRingImageUri,
    effectId: remoteProduct.effectId ?? savedProduct.effectId,
    effectLabel: hasProductText(remoteProduct.effectLabel) ? remoteProduct.effectLabel : savedProduct.effectLabel,
    materialId: remoteProduct.materialId ?? savedProduct.materialId,
    materialLabel: hasProductText(remoteProduct.materialLabel) ? remoteProduct.materialLabel : savedProduct.materialLabel,
    isRing: remoteProduct.isRing ?? savedProduct.isRing,
    // 设计签名仅本地生成,远端不回传;刷新合并时以本地快照为准。
    designSignature: remoteProduct.designSignature ?? savedProduct.designSignature,
  };
}

function resolveRefreshedOrderAddress(remoteOrder: OrderRecord, cachedOrder?: OrderRecord) {
  return remoteOrder.address ?? cachedOrder?.address;
}

function resolveRefreshedOrderAddressUpdateNum(remoteOrder: OrderRecord, cachedOrder?: OrderRecord) {
  // The backend currently returns null for some historical orders. A successful local
  // update must never be downgraded back to zero by that incomplete refresh payload.
  return Math.max(remoteOrder.addressUpdateNum ?? 0, cachedOrder?.addressUpdateNum ?? 0);
}

function reconcileRefreshedOrderStatus(
  remoteOrder: OrderRecord,
  cachedOrder?: OrderRecord
): OrderRecord {
  const now = Date.now();
  const cancellationKey = remoteOrder.orderId || remoteOrder.orderNo;
  const cancellationExpiresAt = RECENT_WECHAT_PAYMENT_CANCELS.get(cancellationKey) ?? 0;

  if (cancellationExpiresAt <= now) {
    RECENT_WECHAT_PAYMENT_CANCELS.delete(cancellationKey);
  } else if (
    cachedOrder?.status === 'pending-payment' &&
    (remoteOrder.status === 'closed' || remoteOrder.status === 'cancelled')
  ) {
    // WeChat can return the cancel callback before the order service has settled.
    // Do not replace the freshly-created pending order with that transient close
    // response while the user is being returned to the pending-payment detail.
    return {
      ...remoteOrder,
      status: 'pending-payment',
      paymentDeadlineAt: cachedOrder.paymentDeadlineAt ?? remoteOrder.paymentDeadlineAt,
    };
  }

  // Outside the short WeChat cancellation hand-off window, order status remains
  // server-owned. The local closeWaitTime only controls the pending countdown.
  return remoteOrder;
}

async function preservePendingOrderAfterWechatCancel(order: OrderRecord) {
  const now = new Date().toISOString();
  const pendingOrder: OrderRecord = {
    ...order,
    status: 'pending-payment',
    paidAt: undefined,
    updatedAt: now,
  };

  const paymentDeadlineAt =
    pendingOrder.paymentDeadlineAt ??
    resolveOrderPaymentDeadlineAt(
      pendingOrder.createdAt,
      getCachedGeneralSetting()?.closeWaitTime
    );
  pendingOrder.paymentDeadlineAt = paymentDeadlineAt;
  const deadlineTimestamp = paymentDeadlineAt ? Date.parse(paymentDeadlineAt) : Number.NaN;

  RECENT_WECHAT_PAYMENT_CANCELS.set(
    pendingOrder.orderId || pendingOrder.orderNo,
    Number.isFinite(deadlineTimestamp) ? deadlineTimestamp : Date.now()
  );
  await mergeOrdersIntoCache([pendingOrder]);
  notifyOrderRecordUpdated(pendingOrder);
  return pendingOrder;
}

function clearRecentWechatPaymentCancellation(order: OrderRecord) {
  if (order.orderId) {
    RECENT_WECHAT_PAYMENT_CANCELS.delete(order.orderId);
  }
  if (order.orderNo) {
    RECENT_WECHAT_PAYMENT_CANCELS.delete(order.orderNo);
  }
}

function normalizeLifecycleTime(value?: string) {
  if (!value) {
    return undefined;
  }

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? undefined : new Date(timestamp).toISOString();
}

function normalizeOrderRecord(input: OrderRecord): OrderRecord {
  const normalizedCreatedAt =
    typeof input.createdAt === 'string' && !Number.isNaN(Date.parse(input.createdAt))
      ? new Date(Date.parse(input.createdAt)).toISOString()
      : new Date().toISOString();
  const normalizedPaidAt = input.status === 'pending-payment' ? undefined : normalizeLifecycleTime(input.paidAt);
  const normalizedShippedAt =
    input.status === 'pending-payment' || input.status === 'pending-shipment'
      ? undefined
      : normalizeLifecycleTime(input.shippedAt);
  const normalizedCompletedAt = input.status === 'completed' ? normalizeLifecycleTime(input.completedAt) : undefined;
  // 关闭时间由 useOrders 按系统 closeWaitTime（分钟）统一补齐；仓储不能用
  // 固定默认值提前把远端待支付订单判为关闭，否则会覆盖后台配置。
  const normalizedPaymentDeadlineAt = normalizeLifecycleTime(input.paymentDeadlineAt);
  const normalizedRefundDeadlineAt = resolveRefundDeadlineAt(normalizedPaidAt, input.refundDeadlineAt);

  return {
    ...input,
    status: input.status,
    product: normalizeProduct(input.product),
    address: normalizeAddress(input.address),
    coupon: normalizeCoupon(input.coupon),
    quantity: Math.max(1, toSafeNumber(input.quantity, 1)),
    goodsAmount: toSafeNumber(input.goodsAmount),
    shippingFee: toSafeNumber(input.shippingFee),
    couponDiscount: toSafeNumber(input.couponDiscount),
    payableAmount: toSafeNumber(input.payableAmount),
    paymentDeadlineAt: normalizedPaymentDeadlineAt,
    refundDeadlineAt: normalizedRefundDeadlineAt,
    createdAt: normalizedCreatedAt,
    paidAt: normalizedPaidAt,
    shippedAt: normalizedShippedAt,
    completedAt: normalizedCompletedAt,
    review: input.review
      ? {
          ...input.review,
          rating: toSafeNumber(input.review.rating),
          tags: Array.isArray(input.review.tags) ? input.review.tags : [],
          imageUris: Array.isArray(input.review.imageUris) ? input.review.imageUris : [],
        }
      : undefined,
  };
}

function attachDraftIdToOrder(order: OrderRecord, draftId?: string): OrderRecord {
  if (!draftId || order.product.draftId) {
    return order;
  }

  return {
    ...order,
    product: {
      ...order.product,
      draftId,
    },
  };
}

function resolveCachedDraftId(order: OrderRecord, cache: Map<string, OrderRecord>) {
  return cache.get(order.orderId)?.product.draftId ?? cache.get(order.orderNo)?.product.draftId;
}

const readString = readRemoteString;
const readNumber = readRemoteNumber;
const readBoolean = readRemoteBoolean;
const readIsoTime = readRemoteIsoTime;

function readId(source: Record<string, unknown>, keys: string[]) {
  return readRemoteId(source, keys) || undefined;
}

function inferOrderStatus(source: Record<string, unknown>): OrderStatus {
  const rawStatusText = readString(source, ['orderStatusName', 'statusName', 'orderStatusText', 'statusText', 'status']);
  const rawStatus = readNumber(source, ['orderStatus', 'status']);
  const rawPayStatus = readNumber(source, ['payStatus', 'paymentStatus', 'isPay', 'paidStatus']);
  const completedAt = readIsoTime(source, ['completedAt', 'completeTime', 'finishTime']);
  const shippedAt = readIsoTime(source, ['shippedAt', 'sendTime', 'deliveryTime']);
  const paidAt = readIsoTime(source, ['paidAt', 'payTime']);

  // Numeric lifecycle terminal states are the service contract. A stale
  // orderStatusName/statusText must never turn orderStatus=5 back into payable.
  if (rawStatus === 5 || rawStatus === 50) {
    return 'cancelled';
  }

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
    rawStatusText.includes('退款中') ||
    rawStatusText.includes('refund-pending') ||
    rawStatusText.includes('refunding')
  ) {
    return 'refunding';
  }

  if (
    rawStatusText.includes('已退款') ||
    rawStatusText.includes('退款成功') ||
    rawStatusText.includes('refunded') ||
    rawStatusText.includes('refund') ||
    rawStatusText.includes('退单')
  ) {
    return 'refunded';
  }

  if (rawStatusText.includes('关闭') || rawStatusText.includes('closed')) {
    return 'closed';
  }

  if (rawStatus === 2) {
    return 'refunded';
  }

  if (rawStatus === 6 || rawStatus === 60) {
    return 'refunding';
  }

  if (rawStatus === 7 || rawStatus === 70) {
    return 'closed';
  }

  if (rawStatus === 0 || rawStatus === 10) {
    return 'pending-payment';
  }

  if (rawStatus === 1 && rawPayStatus !== 1 && !paidAt && !completedAt) {
    return 'pending-payment';
  }

  if (rawStatus === 1 || rawStatus === 40) {
    return 'completed';
  }

  if (rawStatus === 3 || rawStatus === 20) {
    return 'pending-shipment';
  }

  if (rawStatus === 4 || rawStatus === 30) {
    return 'pending-receive';
  }

  if (completedAt) {
    return 'completed';
  }

  if (shippedAt) {
    return 'pending-receive';
  }

  if (paidAt) {
    return 'pending-shipment';
  }

  if (rawPayStatus === 0) {
    return 'pending-payment';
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
  return extractRemoteArray<Record<string, unknown>>(payload);
}

function mapRemoteOrder(raw: Record<string, unknown>): OrderRecord {
  const remoteId = readId(raw, ['pkId', 'id', 'orderId']);
  const orderNo = readString(raw, ['orderNo']) || createOrderNo();
  const orderId = remoteId || orderNo;
  const status = inferOrderStatus(raw);
  const quantity = readNumber(raw, ['quantity', 'goodsNum', 'num']) ?? 1;
  const effectPrice = readNumber(raw, ['printEffectPrice', 'effectPrice']) ?? 0;
  const materialPrice = readNumber(raw, ['phoneCasePrice', 'casePrice']) ?? 0;
  const componentTotalAmount = Number((effectPrice + materialPrice).toFixed(2));
  const rawGoodsAmount = readNumber(raw, ['orderPrice', 'designPrice']);
  const goodsAmount =
    rawGoodsAmount !== undefined && !(rawGoodsAmount === 0 && componentTotalAmount > 0)
      ? rawGoodsAmount
      : componentTotalAmount;
  const rawPayableAmount = readNumber(raw, ['payPrice']);
  const payableAmount =
    rawPayableAmount !== undefined && !(rawPayableAmount === 0 && goodsAmount > 0)
      ? rawPayableAmount
      : goodsAmount;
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
  const backgroundTextureUri = readString(raw, ['backgroundTexture', 'backgroundTextureUri', 'backgroundImg']);
  const foregroundTextureUri = readString(raw, ['foregroundTexture', 'foregroundTextureUri', 'foregroundImg']);
  const printImg1Uri = readString(raw, ['printImg1']) || undefined;
  const printImg2Uri = readString(raw, ['printImg2']) || undefined;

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
      draftId: readId(raw, ['draftId', 'sourceDraftId', 'diyDraftId']),
      brandId: readId(raw, ['brandId']),
      brandName: readString(raw, ['brandName']),
      modelId: readId(raw, ['modelId']),
      previewUri: readString(raw, ['showImg', 'printImg', 'printImg1', 'printImg2']),
      caseBackImageUri: readString(raw, ['caseBackImage', 'caseBackImageUri', 'caseBackImg', 'phoneBackImage', 'phoneBackImg', 'baseImg', 'baseImage']),
      caseMaterialImageUri: readString(raw, ['caseMaterialImage', 'caseMaterialImageUri', 'caseImg']),
      caseMaskImageUri: readString(raw, ['caseMaskImage', 'caseMaskImageUri', 'caseMaskImg', 'phoneMaskImage', 'phoneMaskImg', 'maskImg', 'maskImage']),
      caseModelGlbUri: readString(raw, ['caseModelGlb', 'caseModelGlbUri', 'caseGlb', 'caseGlbUri', 'modelGlb', 'modelGlbUri', 'modelLink3d', 'phoneCaseLink3d', 'caseLink3d', 'link3d']),
      showModelUri: readString(raw, ['showModel']),
      backgroundTextureUri: backgroundTextureUri || (printImg2Uri ? printImg1Uri : undefined),
      foregroundTextureUri: foregroundTextureUri || printImg2Uri || printImg1Uri,
      modelName: readString(raw, ['modelName']) || '未命名机型',
      effectId: readId(raw, ['printEffectId', 'effectId']),
      effectLabel: readString(raw, ['printEffectName']),
      materialId: readId(raw, ['phoneCaseId', 'materialId']),
      materialLabel: readString(raw, ['phoneCaseName']),
      isRing: readNumber(raw, ['isRing']),
      effectPrice,
      materialPrice,
      unitSalePrice: payableAmount,
      unitOriginalPrice: goodsAmount,
    },
    address:
      addressText || recipientName || recipientPhone
        ? {
            id: readId(raw, ['addressId']),
            recipientName,
            phone: recipientPhone,
            region: parsedAddress.region,
            addressLine: parsedAddress.addressLine,
            isDefault: readBoolean(raw, ['isDefault', 'isDefaultAddress', 'addressIsDefault', 'defaultAddress']),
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
    // 订单关闭倒计时统一由 closeWaitTime + createdAt 计算，不能使用 closeTime。
    paymentDeadlineAt: undefined,
    refundDeadlineAt: readIsoTime(raw, ['refundDeadlineAt', 'refundExpireTime', 'refundTime']),
    estimatedDeliveryText: readString(raw, ['estimatedDeliveryText', 'deliveryTimeText', 'deliveryTime']),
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
    addressUpdateNum: Math.max(0, readNumber(raw, ['addressUpdateNum']) ?? 0),
    review,
  });
}

async function readStoredOrderRecords() {
  const storageKey = await getScopedOrderStorageKey();
  const raw = await AsyncStorage.getItem(storageKey);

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
  const storageKey = await getScopedOrderStorageKey();
  await AsyncStorage.setItem(storageKey, JSON.stringify(orders));
  return orders;
}

async function fetchRemoteOrders(search: Partial<OrdOrderBeanAO> = {}) {
  // 用户身份由 Authorization 请求头携带，订单查询不再显式传 userId。
  const result = await orderApi.findPageBySearch({
    pageNum: search.pageNum ?? 1,
    pageSize: search.pageSize ?? 100,
    orderNo: search.orderNo,
    orderStatus: search.orderStatus,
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
    const cachedOrder = byIdentity.get(order.orderId) ?? byIdentity.get(order.orderNo);
    const reconciledOrder = reconcileRefreshedOrderStatus(order, cachedOrder);
    const mergedOrder = attachDraftIdToOrder(
      {
        ...reconciledOrder,
        product: mergeOrderProductSnapshot(reconciledOrder.product, cachedOrder?.product),
        address: resolveRefreshedOrderAddress(reconciledOrder, cachedOrder),
        addressUpdateNum: resolveRefreshedOrderAddressUpdateNum(reconciledOrder, cachedOrder),
      },
      resolveCachedDraftId(reconciledOrder, byIdentity)
    );
    byIdentity.set(mergedOrder.orderId, mergedOrder);
    byIdentity.set(mergedOrder.orderNo, mergedOrder);
  }

  const merged = Array.from(
    new Map(
      nextOrders.map((order) => {
        const cachedOrder = byIdentity.get(order.orderId) ?? byIdentity.get(order.orderNo);
        const reconciledOrder = reconcileRefreshedOrderStatus(order, cachedOrder);
        const mergedOrder = attachDraftIdToOrder(
          {
            ...reconciledOrder,
            product: mergeOrderProductSnapshot(reconciledOrder.product, cachedOrder?.product),
            address: resolveRefreshedOrderAddress(reconciledOrder, cachedOrder),
            addressUpdateNum: resolveRefreshedOrderAddressUpdateNum(reconciledOrder, cachedOrder),
          },
          resolveCachedDraftId(reconciledOrder, byIdentity)
        );
        return [mergedOrder.orderId, mergedOrder];
      })
    ).values()
  );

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
        const cachedOrder = (await readStoredOrderRecords()).find(
          (item) => item.orderId === order.orderId || item.orderNo === order.orderNo
        );
        const reconciledOrder = reconcileRefreshedOrderStatus(nextOrder, cachedOrder);
        await mergeOrdersIntoCache([reconciledOrder]);
        notifyOrderRecordUpdated(reconciledOrder);
        return reconciledOrder;
      }
    }

    const orders = await fetchRemoteOrders({
      orderNo: order.orderNo,
      pageSize: 20,
    });
    const nextOrder = orders.find((item) => item.orderNo === order.orderNo) ?? null;

    if (nextOrder) {
      const cachedOrder = (await readStoredOrderRecords()).find(
        (item) => item.orderId === order.orderId || item.orderNo === order.orderNo
      );
      const reconciledOrder = reconcileRefreshedOrderStatus(nextOrder, cachedOrder);
      await mergeOrdersIntoCache([reconciledOrder]);
      notifyOrderRecordUpdated(reconciledOrder);
      return reconciledOrder;
    }

    return nextOrder;
  } catch {
    return null;
  }
}

async function waitForConfirmedPayment(order: OrderRecord) {
  for (const delayMs of ORDER_PAYMENT_CONFIRMATION_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await wait(delayMs);
    }

    const refreshedOrder = await refreshOrderByIdentity(order);

    if (!refreshedOrder) {
      continue;
    }

    const cachedOrders = await readStoredOrderRecords();
    const currentOrder =
      cachedOrders.find(
        (item) => item.orderId === refreshedOrder.orderId || item.orderNo === refreshedOrder.orderNo
      ) ?? refreshedOrder;

    debugOrder('wechat return server status', {
      orderId: currentOrder.orderId,
      status: currentOrder.status,
      delayMs,
    });

    if (isPaymentConfirmedOrderStatus(currentOrder.status)) {
      return currentOrder;
    }

    if (currentOrder.status === 'cancelled' || currentOrder.status === 'closed') {
      return null;
    }
  }

  return null;
}

const orderDetailRequests = new Map<string, Promise<OrderRecord | null>>();

/**
 * 按订单号查询单条订单详情。
 * 同一订单的在途查询只保留一次：页面自身的聚焦查询与 useOrders 的聚焦刷新几乎同时触发时，
 * 后续调用复用同一个 Promise，避免同一条订单被请求两次。
 */
export async function refreshOrderDetail(orderId: string) {
  const inFlightRequest = orderDetailRequests.get(orderId);

  if (inFlightRequest) {
    return inFlightRequest;
  }

  const request = fetchOrderDetail(orderId).finally(() => {
    orderDetailRequests.delete(orderId);
  });
  orderDetailRequests.set(orderId, request);

  return request;
}

async function fetchOrderDetail(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;

  if (!getAccessToken()) {
    return null;
  }

  const remoteIdentifier = toApiId(
    currentOrder ? resolveRemoteOrderIdentifier(currentOrder) : orderId
  );

  if (remoteIdentifier !== undefined) {
    const result = await orderApi.findById(remoteIdentifier);
    const payload = unwrapApiResult<OrdOrderBean>(result, {
      fallbackMessage: '获取订单详情失败。',
    });

    if (payload && typeof payload === 'object') {
      const nextOrder = mapRemoteOrder(payload as unknown as Record<string, unknown>);
      const reconciledOrder = reconcileRefreshedOrderStatus(nextOrder, currentOrder ?? undefined);
      await mergeOrdersIntoCache([reconciledOrder]);
      notifyOrderRecordUpdated(reconciledOrder);
      return reconciledOrder;
    }
  }

  if (!currentOrder) {
    const remoteOrders = await fetchRemoteOrders({
      orderNo: orderId,
      pageSize: 20,
    });
    const matchedOrder = remoteOrders.find(
      (order) => order.orderId === orderId || order.orderNo === orderId
    );

    if (matchedOrder) {
      await mergeOrdersIntoCache([matchedOrder]);
      notifyOrderRecordUpdated(matchedOrder);
    }

    return matchedOrder ?? null;
  }

  const refreshedOrder = await refreshOrderByIdentity(currentOrder);
  return refreshedOrder;
}

/** 将接口返回的时间统一为 "YYYY-MM-DD HH:mm:ss"；支持毫秒/秒时间戳与日期字符串。 */
function normalizeExpressTraceTime(raw: string) {
  if (!raw) {
    return '';
  }

  const trimmed = raw.trim();
  const timestamp = /^\d{13}$/.test(trimmed)
    ? Number(trimmed)
    : /^\d{10}$/.test(trimmed)
      ? Number(trimmed) * 1000
      : undefined;

  if (timestamp === undefined) {
    return trimmed;
  }

  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const pad = (value: number) => String(value).padStart(2, '0');

  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  ].join(' ');
}

/** 把单条轨迹原始数据映射为展示结构。 */
function mapExpressTraceItem(source: Record<string, unknown>): OrderExpressTrace {
  return {
    statusText: readString(source, ['categoryName', 'operationTitle', 'logisticsStatusDesc', 'statusText', 'status']),
    content: readString(source, ['desc', 'operationRemark', 'content', 'context', 'remark', 'description']),
    operationTime: normalizeExpressTraceTime(
      readString(source, ['time', 'operationTime', 'acceptTime', 'ftime', 'createTime'])
    ),
  };
}

/** 拉取订单物流轨迹（GET /v1/ordOrder/expressInfo/{pkId}），失败或缺少标识时返回空数组。 */
export async function fetchOrderExpressTraces(order: OrderRecord | null): Promise<OrderExpressTrace[]> {
  if (!order) {
    return [];
  }

  if (!getAccessToken()) {
    debugOrder('express traces skipped: no access token', { orderId: order.orderId });
    return [];
  }

  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(order));

  if (remoteIdentifier === undefined) {
    debugOrder('express traces skipped: no numeric remote pkId', {
      orderId: order.orderId,
      remoteId: order.remoteId ?? null,
      orderIdRaw: order.orderId,
    });
    return [];
  }

  const result = await orderApi.getExpressInfo(remoteIdentifier);

  // 部分环境可能直接返回裸数组而非 ApiResult 包裹，这里做双结构兼容。
  let payload: unknown = result;

  if (result && typeof result === 'object' && 'code' in result) {
    payload = unwrapApiResult<unknown>(result, {
      fallbackMessage: '获取物流信息失败。',
      allowEmpty: true,
    });
  }

  const packages = extractRemoteArray<Record<string, unknown>>(payload);
  const traces: OrderExpressTrace[] = [];

  for (const pkg of packages) {
    const rawTraceList = pkg.logisticsTraceDetailList;
    const statusDesc = readString(pkg, ['logisticsStatusDesc', 'statusText', 'status']);

    if (Array.isArray(rawTraceList)) {
      // 包裹结构：轨迹按时间升序返回，倒序后最新一条携带包裹级状态描述（如「已签收」）。
      const packageTraces = rawTraceList
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map(mapExpressTraceItem)
        .filter((item) => Boolean(item.content || item.operationTime))
        .reverse();

      if (packageTraces.length > 0 && statusDesc && !packageTraces[0].statusText) {
        packageTraces[0] = { ...packageTraces[0], statusText: statusDesc };
      }

      traces.push(...packageTraces);
      continue;
    }

    // 兜底：单条轨迹直接平铺在包裹对象上的结构（如电商通用 getOrderTrace 返回）。
    traces.push(mapExpressTraceItem(pkg));
  }

  debugOrder('express traces fetched', { remoteIdentifier, count: traces.length });

  return traces;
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
  return normalizeRemoteHttpUrl(uri);
}

function resolveDraftCraftMode(draft: DiyDraft | null): DiyCraftMode {
  return draft?.product.craftMode === 'dual' ? 'dual' : 'single';
}

async function uploadOrderPrintImage(input: {
  fileName: string;
  localUri?: string;
  remoteUri?: string;
}) {
  // 本地文件是当前草稿最新导出；存在本地图时不能复用旧远端图。
  if (input.localUri) {
    const uploadResult = await uploadImageToRemote({
      uri: input.localUri,
      fileName: input.fileName,
      contentType: 'image/png',
    });

    return uploadResult.showUrl;
  }

  return toRemoteImageUri(input.remoteUri);
}

/**
 * 单层工艺的前景印刷图(printImg2) = 纯定位图(不带设计内容,不合成):
 * 带磁环 → 带磁环定位图,否则正常定位图。优先直接复用远端地址(不重复下载/上传);
 * 地址缺失(机型无定位图数据/老快照)时回退本地 knife 兜底资源并上传,
 * 保证"一律两张"的铁律在下单草稿与复购(快照)两条路径上行为一致。
 */
async function resolveSingleLayerKnifePrint(input: {
  /** 是否带磁环:决定复用正常还是带磁环定位图。 */
  hasRing: boolean;
  /** 正常定位图地址(草稿/快照同名字段)。 */
  knifeImageUri?: string;
  /** 带磁环定位图地址。 */
  knifeRingImageUri?: string;
  /** 兜底上传时的文件名前缀(草稿 ID 或订单标识)。 */
  baseName: string;
}) {
  const remoteUri = toRemoteImageUri(input.hasRing ? input.knifeRingImageUri : input.knifeImageUri);

  if (remoteUri) {
    return remoteUri;
  }

  const fallbackKnifeUri = await resolveKnifeFallbackAssetUri(input.hasRing);
  return uploadOrderPrintImage({
    fileName: `${input.baseName}-knife-foreground.png`,
    localUri: fallbackKnifeUri,
  });
}

async function resolveOrderPrintImages(draft: DiyDraft | null, product: OrderProductSnapshot) {
  if (!draft) {
    const backgroundTextureUri = toRemoteImageUri(product.backgroundTextureUri);
    const foregroundTextureUri = toRemoteImageUri(product.foregroundTextureUri);
    const previewUri = toRemoteImageUri(product.previewUri);
    const isDual = Boolean(backgroundTextureUri);
    const printImg1 = backgroundTextureUri ?? foregroundTextureUri ?? previewUri;

    // printImg2:双层 = 原订单前景合成图;单层(新格式) = 纯定位图,按磁环复用
    // 下单时记录的定位图地址(快照 caseKnifeImageUri / caseKnifeRingImageUri)。
    // 与下单草稿路径同一规则:地址缺失时回退本地 knife 兜底上传。
    const printImg2 = isDual
      ? foregroundTextureUri
      : await resolveSingleLayerKnifePrint({
          hasRing: product.isRing === 1,
          knifeImageUri: product.caseKnifeImageUri,
          knifeRingImageUri: product.caseKnifeRingImageUri,
          baseName: product.draftId ?? 'design',
        });

    if (!printImg1) {
      throw new Error('该订单缺少可复用的印刷图，请返回原设计重新提交制作。');
    }

    return {
      previewUri: previewUri ?? printImg1,
      printImg1,
      printImg2,
    };
  }

  const craftMode = resolveDraftCraftMode(draft);
  // loadDiyDraft 已完成存储映射；此后只读写同一领域文档的 exports。
  let previewUri: string | undefined;

  if (draft.exports.renderedPreviewUri) {
    const uploadResult = await uploadImageToRemote({
      uri: draft.exports.renderedPreviewUri,
      fileName: `${draft.draftId || 'design'}-preview.png`,
      contentType: 'image/png',
    });

    previewUri = uploadResult.showUrl;
    draft.exports.renderedPreviewRemoteUri = uploadResult.showUrl;
  } else {
    previewUri =
      toRemoteImageUri(draft.exports.renderedPreviewRemoteUri) ??
      toRemoteImageUri(draft.summary.renderedPreviewRemoteUri);
  }

  // 确认页可能带入旧的商品快照；只有当前草稿没有合成图时，才允许回退到它。
  // 否则订单展示图会被裸机模型图覆盖掉，和第三步缩略图不一致。
  if (!previewUri) {
    previewUri = toRemoteImageUri(product.previewUri);
  }

  const printImg1 = await uploadOrderPrintImage({
    fileName: `${draft.draftId || 'design'}-print-1.png`,
    // 工厂合成图（定位图尺寸）优先上传；未完成合成时回退到编辑导出的设计图。
    localUri: draft.exports.factoryCompositeImg1Uri ?? draft.exports.printImg1Uri ?? draft.summary.printImg1Uri,
    remoteUri: draft.exports.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri,
  });

  if (printImg1) {
    draft.exports.printImg1RemoteUri = printImg1;
  }

  let printImg2: string | undefined;

  if (craftMode === 'dual') {
    printImg2 = await uploadOrderPrintImage({
      fileName: `${draft.draftId || 'design'}-print-2.png`,
      // 工厂合成图（定位图尺寸）优先上传；未完成合成时回退到编辑导出的设计图。
      localUri: draft.exports.factoryCompositeImg2Uri ?? draft.exports.printImg2Uri ?? draft.summary.printImg2Uri,
      remoteUri: draft.exports.printImg2RemoteUri ?? draft.summary.printImg2RemoteUri,
    });

    if (printImg2) {
      draft.exports.printImg2RemoteUri = printImg2;
    }
  } else {
    // 单层工艺也上传两张:前景图 = 纯定位图(不带设计内容,不合成)。
    // 取图规则与复购(快照)路径共用 resolveSingleLayerKnifePrint:
    // 远端地址直接复用(不重复下载/上传),缺失时回退本地 knife 兜底资源并上传。
    printImg2 = await resolveSingleLayerKnifePrint({
      hasRing: (draft.product.materialVariantKey ?? '').toLowerCase() === 'mag-safe',
      knifeImageUri: draft.product.caseKnifeImageUri,
      knifeRingImageUri: draft.product.caseKnifeRingImageUri,
      baseName: draft.draftId ?? 'design',
    });
  }

  if (!printImg1) {
    throw new Error('未找到有效的印刷图，请返回 DIY 编辑器重新提交制作。');
  }

  if (craftMode === 'dual' && !printImg2) {
    throw new Error('双层工艺需要同时生成背景图和前景图，请返回 DIY 编辑器重新提交制作。');
  }

  if (craftMode === 'single' && !printImg2) {
    throw new Error('单层工艺需要同时上传背景合成图与前景定位图，请稍后重试。');
  }

  draft.updatedAt = new Date().toISOString();
  await saveDiyDraft(draft);

  return {
    previewUri: previewUri ?? printImg1,
    printImg1,
    printImg2,
  };
}

async function resolveOrderShowModel(
  input: CreateOrderInput,
  draft: Awaited<ReturnType<typeof loadDiyDraft>>
) {
  return normalizeRemoteHttpUrl(
    draft?.product.caseModelGlbUri ?? input.product.caseModelGlbUri ?? input.product.showModelUri
  );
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
  if (input.product.isRing === 0 || input.product.isRing === 1) {
    return input.product.isRing;
  }

  const materialVariantKey = draft?.product.materialVariantKey?.trim().toLowerCase();
  const materialVariantLabel = draft?.product.materialVariantLabel?.trim() ?? '';
  const materialLabel = input.product.materialLabel?.trim() ?? draft?.product.materialLabel?.trim() ?? '';
  const joinedText = `${materialVariantLabel} ${materialLabel}`.toLowerCase();

  if (materialVariantKey === 'mag-safe') {
    return 1;
  }

  if (joinedText.includes('磁环') || joinedText.includes('磁吸') || joinedText.includes('magsafe')) {
    return 1;
  }

  return 0;
}

function resolveOrderComponentPrices(input: CreateOrderInput, draft: Awaited<ReturnType<typeof loadDiyDraft>>) {
  const effectPrice = toSafeNumber(input.product.effectPrice ?? draft?.product.effectPrice);
  const materialBasePrice = toSafeNumber(
    input.product.materialBasePrice ?? draft?.product.materialCasePrice
  );
  const materialRingPrice = toSafeNumber(
    input.product.materialRingPrice ?? draft?.product.materialRingPrice
  );
  const explicitMaterialPrice = input.product.materialPrice ?? draft?.product.materialPrice;
  const isRing = resolveIsRingFromDraft(input, draft);
  const materialPrice =
    explicitMaterialPrice !== undefined
      ? toSafeNumber(explicitMaterialPrice)
      : isRing
        ? Number((materialBasePrice + materialRingPrice).toFixed(2))
        : materialBasePrice;

  return {
    effectPrice,
    materialPrice,
  };
}

async function handleWechatPay(
  payload: unknown,
  options?: {
    resolveOnAppActive?: boolean;
  }
) {
  debugOrder('handle wechat pay payload', payload);

  if (Platform.OS === 'web') {
    throw new Error('Web 端不支持微信支付，请在 App 内完成支付。');
  }

  const payOptions = parseWechatPayOptions(payload);
  debugOrder('handle wechat pay parsed options', payOptions);

  if (!payOptions) {
    throw new Error('后端未返回微信支付参数，无法拉起真实支付。');
  }

  return requestWechatPay(payOptions, {
    waitForResult: true,
    resolveOnAppActive: options?.resolveOnAppActive,
  });
}

type WechatPayResult = Awaited<ReturnType<typeof handleWechatPay>>;

function getWechatPayResultExtraInfo(result: WechatPayResult) {
  if ('extraData' in result) {
    return result.extraData;
  }

  return result.extraInfo;
}

async function buildRemoteCreatePayload(
  input: CreateOrderInput,
  orderNo: string
): Promise<{ payload: OrdOrderBean; designSignature?: string }> {
  let draft = input.sourceDraftId ? await loadDiyDraft(input.sourceDraftId) : null;

  if (draft) {
    draft = await backfillDiyDraftCatalogIdentity(draft);

    // 合成图不缓存:每次下单前都在订单收口处强制重新合成,
    // 上传给后端的 print 图必须来自"这一次"合成,杜绝复用历史旧图。
    // 该步骤覆盖所有下单路径(编辑器提交/工艺页提交/再买一单),失败一律阻断,
    // 不允许静默回退旧合成图或无定位点的裸设计图。
    const composite = await ensureFactoryCompositeForDraft(draft.draftId);

    if (composite.status !== 'ready') {
      throw new Error(composite.error ?? '印刷图合成失败，请返回 DIY 编辑器重新提交制作。');
    }

    // 重新读取草稿,确保 resolveOrderPrintImages 拿到的是本次合成产物地址。
    // 读不到说明草稿在支付过程中被删除,订单已无法代表该设计,必须失败而不是
    // 拿着合成前的旧草稿对象继续(可能误传旧产物)。
    const refreshedDraft = await loadDiyDraft(draft.draftId);

    if (!refreshedDraft) {
      throw new Error('当前设计草稿已被删除，请返回 DIY 编辑器重新提交制作。');
    }

    draft = refreshedDraft;
  }

  const isRing = resolveIsRingFromDraft(input, draft);
  const { effectPrice, materialPrice } = resolveOrderComponentPrices(input, draft);
  const goodsAmount = Number(((effectPrice + materialPrice) * input.quantity).toFixed(2));
  const payableAmount = goodsAmount;

  const modelId = toNumericOrStringId(draft?.product.modelId ?? input.product.modelId);
  const modelName = draft?.product.modelName?.trim() || input.product.modelName?.trim();
  const brandId = toNumericOrStringId(draft?.product.brandId ?? input.product.brandId);
  const brandName = draft?.product.brandName?.trim() || input.product.brandName?.trim();
  const phoneCaseId = toNumericOrStringId(draft?.product.materialId ?? input.product.materialId);
  const printEffectId = toNumericOrStringId(draft?.product.effectId ?? input.product.effectId);
  const missingFields = [
    !brandId ? '品牌ID' : null,
    !brandName ? '品牌名称' : null,
    !modelId ? '机型ID' : null,
    !modelName || modelName === '未命名机型' ? '机型名称' : null,
    !phoneCaseId ? '材质ID' : null,
    !printEffectId ? '呈现效果ID' : null,
  ].filter((item): item is string => Boolean(item));

  if (
    !brandId ||
    !brandName ||
    !modelId ||
    !modelName ||
    modelName === '未命名机型' ||
    !phoneCaseId ||
    !printEffectId
  ) {
    throw new Error(
      `订单商品信息不完整（缺少${missingFields.join('、')}），请重新选择手机型号、呈现效果和材质后再试。`
    );
  }

  const printImages = await resolveOrderPrintImages(draft, input.product);
  const showModel = await resolveOrderShowModel(input, draft);

  // 设计签名:取印刷图落库后的草稿状态(此刻之后草稿再无写入)。
  // 用于待支付订单复用前校验"当前设计是否仍是下单时的那一版"。
  const designSignature = draft ? createOrderDesignSignature(draft) : undefined;

  const remotePayload: OrdOrderBean = {
    address: `${input.address.region}${input.address.addressLine}`.trim(),
    brandId,
    brandName,
    designPrice: goodsAmount,
    modelId,
    modelName,
    isRing,
    orderNo,
    orderPrice: goodsAmount,
    orderSource: resolveOrderSourceByPlatform(),
    payPrice: payableAmount,
    phoneCaseId,
    phoneCaseName: input.product.materialLabel,
    phoneCasePrice: materialPrice,
    printEffectId,
    printEffectName: input.product.effectLabel,
    printEffectPrice: effectPrice,
    printImg: printImages.previewUri,
    printImg1: printImages.printImg1,
    printImg2: printImages.printImg2,
    recipient: input.address.recipientName,
    recipientPhone: normalizePhoneNumber(input.address.phone),
    showImg: printImages.previewUri,
    showModel,
  };

  return { payload: remotePayload, designSignature };
}

/**
 * 订单设计签名:参与订单印刷图产出的全部输入的指纹
 * (设计印刷图文件/工艺模式/磁环/定位图/线稿)。
 * 只有真正的设计或规格变化才会改变签名;草稿上合成状态写入、目录回填、
 * 远端地址补录等与设计无关的保存不会影响它——因此它是"是否同一版设计"
 * 的可靠判据(草稿 updatedAt 会被无关保存污染,不能用作判据)。
 */
function createOrderDesignSignature(draft: DiyDraft) {
  const craftMode = draft.product.craftMode === 'dual' ? 'dual' : 'single';
  const printImg1Uri = draft.exports.printImg1Uri ?? draft.summary.printImg1Uri;
  const printImg2Uri = draft.exports.printImg2Uri ?? draft.summary.printImg2Uri;

  return JSON.stringify({
    craftMode,
    printImg1Uri: printImg1Uri ?? null,
    printImg2Uri: craftMode === 'dual' ? (printImg2Uri ?? null) : null,
    hasRing: (draft.product.materialVariantKey ?? '').toLowerCase() === 'mag-safe',
    knifeImageUri: draft.product.caseKnifeImageUri ?? null,
    knifeRingImageUri: draft.product.caseKnifeRingImageUri ?? null,
    lineImageUri: draft.product.caseLineImageUri ?? null,
  });
}

let orderRecordsRequest: Promise<OrderRecord[]> | null = null;

/**
 * 拉取订单列表（远端第一页 + 本地快照合并）。
 * 同一时刻只保留一次在途请求：页面挂载与聚焦几乎同时触发（useEffect + useFocusEffect）时，
 * 后续调用复用同一个 Promise，避免订单列表被重复请求与并发写缓存。
 */
export async function loadOrderRecords() {
  if (orderRecordsRequest) {
    return orderRecordsRequest;
  }

  orderRecordsRequest = fetchOrderRecords().finally(() => {
    orderRecordsRequest = null;
  });

  return orderRecordsRequest;
}

async function fetchOrderRecords(): Promise<OrderRecord[]> {
  if (!getAccessToken()) {
    await saveOrderRecords([]);
    return [] as OrderRecord[];
  }

  const currentOrders = await readStoredOrderRecords();
  const cache = new Map<string, OrderRecord>();

  currentOrders.forEach((order) => {
    cache.set(order.orderId, order);
    cache.set(order.orderNo, order);
  });

  let remoteOrders: OrderRecord[] = [];

  try {
    remoteOrders = await fetchRemoteOrders();
  } catch (error) {
    if (!DEVELOPMENT_ORDER_MOCK_ENABLED) {
      throw error;
    }
  }

  const remoteOrdersWithMocks = injectDevelopmentMockOrders(remoteOrders);
  const ordersWithDraftIds = remoteOrdersWithMocks.map((order) => {
    const cachedOrder = cache.get(order.orderId) ?? cache.get(order.orderNo);
    const reconciledOrder = reconcileRefreshedOrderStatus(order, cachedOrder);

    return attachDraftIdToOrder(
      {
        ...reconciledOrder,
        product: mergeOrderProductSnapshot(reconciledOrder.product, cachedOrder?.product),
        address: resolveRefreshedOrderAddress(reconciledOrder, cachedOrder),
      },
      resolveCachedDraftId(reconciledOrder, cache)
    );
  });
  await saveOrderRecords(ordersWithDraftIds);
  return ordersWithDraftIds;
}

/**
 * 订单列表分页加载：按服务端 orderStatus（空 = 全部）与 pageNum/pageSize 拉取一页。
 * 接口返回 Result<List<...>> 不带 total，调用方用「本页条数 === pageSize」判断是否还有下一页。
 * 结果按 loadOrderRecords 同口径补齐（缓存快照合并 + 草稿 ID + 展示字段），
 * 并 merge 进本地订单缓存（不覆盖），保证详情/复购/我的设计仍能命中未加载页的历史订单。
 */
export async function loadRemoteOrderPage(input: {
  orderStatus?: number;
  pageNum: number;
  pageSize: number;
}) {
  if (!getAccessToken()) {
    return [] as OrderRecord[];
  }

  const remoteOrders = await fetchRemoteOrders({
    orderStatus: input.orderStatus,
    pageNum: input.pageNum,
    pageSize: input.pageSize,
  });
  const currentOrders = await readStoredOrderRecords();
  const cache = new Map<string, OrderRecord>();

  currentOrders.forEach((order) => {
    cache.set(order.orderId, order);
    cache.set(order.orderNo, order);
  });

  const pageOrders = remoteOrders.map((order) => {
    const cachedOrder = cache.get(order.orderId) ?? cache.get(order.orderNo);
    const reconciledOrder = reconcileRefreshedOrderStatus(order, cachedOrder);

    return attachDraftIdToOrder(
      {
        ...reconciledOrder,
        product: mergeOrderProductSnapshot(reconciledOrder.product, cachedOrder?.product),
        address: resolveRefreshedOrderAddress(reconciledOrder, cachedOrder),
        addressUpdateNum: resolveRefreshedOrderAddressUpdateNum(reconciledOrder, cachedOrder),
      },
      resolveCachedDraftId(reconciledOrder, cache)
    );
  });

  await mergeOrdersIntoCache(pageOrders);
  return pageOrders;
}

export async function loadCachedOrderRecords() {
  if (!getAccessToken()) {
    return [] as OrderRecord[];
  }

  return readStoredOrderRecords();
}

/** 各状态订单数量的零值（未登录或接口无数据时使用）。 */
export const EMPTY_ORDER_STATUS_COUNTS: OrderStatusCounts = {
  all: 0,
  'pending-payment': 0,
  'pending-shipment': 0,
  'pending-receive': 0,
  completed: 0,
};

/** 各 tab 状态在计数接口里的 orderStatus 数字码（与后端订单状态枚举一致）。 */
const ORDER_STATUS_COUNT_CODES = {
  'pending-payment': '0',
  'pending-shipment': '3',
  'pending-receive': '4',
  completed: '1',
} as const;

/**
 * 拉取各状态订单数量（GET /v1/ordOrder/countOrderStatus）。
 * 供「我的」页角标使用，避免为了几个数字去请求整个订单列表。
 * 接口返回 data 为 { orderStatus: 数量 } 的字典，数量可能是字符串。
 */
export async function loadOrderStatusCounts(): Promise<OrderStatusCounts> {
  if (!getAccessToken()) {
    return EMPTY_ORDER_STATUS_COUNTS;
  }

  const result = await orderApi.countOrderStatus();
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '获取订单数量失败。',
  });

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return EMPTY_ORDER_STATUS_COUNTS;
  }

  const source = payload as Record<string, unknown>;
  const readCount = (code: string) => {
    const parsed = Number(source[code]);

    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  };
  const all = Object.keys(source)
    .filter((key) => /^\d+$/.test(key))
    .reduce((total, key) => total + readCount(key), 0);

  return {
    all,
    'pending-payment': readCount(ORDER_STATUS_COUNT_CODES['pending-payment']),
    'pending-shipment': readCount(ORDER_STATUS_COUNT_CODES['pending-shipment']),
    'pending-receive': readCount(ORDER_STATUS_COUNT_CODES['pending-receive']),
    completed: readCount(ORDER_STATUS_COUNT_CODES.completed),
  };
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

  const pendingDraftOrders = phaseOneInput.sourceDraftId
    ? (await readStoredOrderRecords()).filter(
        (order) =>
          order.status === 'pending-payment' &&
          order.product.draftId === phaseOneInput.sourceDraftId &&
          resolveRemoteOrderIdentifier(order) !== undefined
      )
    : [];

  if (pendingDraftOrders.length > 0) {
    // 复用同草稿待支付订单(防重复下单/重复进确认页产生订单垃圾)的前提:
    // 当前设计与创建该订单时完全一致。用设计签名比对,不能用草稿 updatedAt——
    // 它会被合成状态写入、目录回填等与设计无关的保存刷新,
    // 导致"没改设计也被判过期、每次支付都新建订单"。
    // 扫描全部同草稿待支付单(而不是取第一笔):存在多笔(含历史过期单)时,
    // 只要有一笔与当前设计签名一致就复用它,避免反复新建。
    const currentDraft = phaseOneInput.sourceDraftId
      ? await loadDiyDraft(phaseOneInput.sourceDraftId)
      : null;
    const currentDesignSignature = currentDraft
      ? createOrderDesignSignature(currentDraft)
      : undefined;
    const reusableOrder = currentDesignSignature
      ? pendingDraftOrders.find((order) => order.product.designSignature === currentDesignSignature)
      : undefined;

    if (reusableOrder) {
      debugOrder('reuse pending order for payment', {
        orderId: reusableOrder.orderId,
        draftId: phaseOneInput.sourceDraftId,
      });
      return payOrder(reusableOrder.orderId);
    }

    debugOrder('pending order outdated (design changed), create new order', {
      draftId: phaseOneInput.sourceDraftId,
      pendingOrders: pendingDraftOrders.map((order) => ({
        orderId: order.orderId,
        designSignature: order.product.designSignature,
      })),
      currentDesignSignature,
    });
  }

  const orderNo = createOrderNo();
  const { payload, designSignature } = await buildRemoteCreatePayload(phaseOneInput, orderNo);
  const isDualLayerDesign = Boolean(phaseOneInput.product.backgroundTextureUri);
  const persistedProductSnapshot: OrderProductSnapshot = {
    ...phaseOneInput.product,
    previewUri: payload.showImg ?? payload.printImg ?? phaseOneInput.product.previewUri,
    backgroundTextureUri: isDualLayerDesign ? payload.printImg1 ?? phaseOneInput.product.backgroundTextureUri : undefined,
    foregroundTextureUri:
      (isDualLayerDesign ? payload.printImg2 : payload.printImg1) ?? phaseOneInput.product.foregroundTextureUri,
    showModelUri: payload.showModel ?? phaseOneInput.product.showModelUri,
    designSignature,
  };
  debugOrder('create order request payload', payload);
  const saveResult = await orderApi.save(payload);
  debugOrder('create order save result', saveResult);

  const savedRemotePayload = unwrapApiResult<unknown>(saveResult, {
    allowEmpty: true,
    fallbackMessage: '创建订单失败。',
  });

  const savedOrderRaw =
    savedRemotePayload && typeof savedRemotePayload === 'object'
      ? mapRemoteOrder(savedRemotePayload as Record<string, unknown>)
      : null;
  const savedOrder = savedOrderRaw
    ? attachDraftIdToOrder(
        {
          ...savedOrderRaw,
          product: mergeOrderProductSnapshot(savedOrderRaw.product, persistedProductSnapshot),
          // 下单接口未回传默认标识时，保留确认页已选地址的快照，避免待支付详情丢失“默认”。
          address: savedOrderRaw.address
            ? {
                ...savedOrderRaw.address,
                isDefault: Boolean(savedOrderRaw.address.isDefault || phaseOneInput.address.isDefault),
              }
            : phaseOneInput.address,
        },
        phaseOneInput.sourceDraftId
      )
    : null;

  if (!savedOrder) {
    throw new Error('订单创建失败：后端未返回完整订单详情（缺少支付所需主键）。');
  }

  await mergeOrdersIntoCache([savedOrder]);
  notifyOrderRecordUpdated(savedOrder);
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(savedOrder));
  debugOrder('create order resolved remote identifier', {
    orderNo,
    remoteIdentifier,
    savedOrder,
  });

  if (remoteIdentifier === undefined) {
    throw new Error('订单主键缺失，无法发起支付。');
  }

  const payApiResult = await orderApi.pay(remoteIdentifier);
  debugOrder('create order pay result', payApiResult);

  const payPayload = unwrapApiResult<unknown>(payApiResult, {
    allowEmpty: true,
    fallbackMessage: '支付失败。',
  });
  let wechatPayResult: WechatPayResult;

  try {
    wechatPayResult = await handleWechatPay(payPayload, {
      resolveOnAppActive: true,
    });
  } catch (error) {
    if (!shouldKeepOrderPendingAfterWechatError(error)) {
      throw error;
    }

    debugOrder('create order payment pending confirmation', {
      orderId: savedOrder.orderId,
      message: error instanceof Error ? error.message : String(error),
    });

    if (isWechatPayCanceled(error)) {
      await preservePendingOrderAfterWechatCancel(savedOrder);
    }

    if (isWechatPayPendingConfirmationError(error)) {
      const confirmedOrder = await waitForConfirmedPayment(savedOrder);

      if (confirmedOrder) {
        debugOrder('create order payment confirmed by server', {
          orderId: confirmedOrder.orderId,
          status: confirmedOrder.status,
        });
        return confirmedOrder;
      }
    }

    throw new PendingPaymentOrderError(
      savedOrder.orderId,
      { paymentCanceled: isWechatPayCanceled(error) }
    );
  }

  const now = new Date().toISOString();
  const finalOrder = attachDraftIdToOrder(
    {
      ...savedOrder,
      status: 'pending-shipment',
      paidAt: now,
      updatedAt: now,
    },
    phaseOneInput.sourceDraftId
  );
  await mergeOrdersIntoCache([finalOrder]);
  notifyOrderRecordUpdated(finalOrder);
  debugOrder('create order wechat pay succeeded', {
    orderId: finalOrder.orderId,
    extraInfo: getWechatPayResultExtraInfo(wechatPayResult),
  });
  return finalOrder;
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
  let wechatPayResult: WechatPayResult;

  try {
    wechatPayResult = await handleWechatPay(payPayload, {
      resolveOnAppActive: true,
    });
  } catch (error) {
    if (!shouldKeepOrderPendingAfterWechatError(error)) {
      throw error;
    }

    debugOrder('pay order pending confirmation', {
      orderId: currentOrder.orderId,
      message: error instanceof Error ? error.message : String(error),
    });

    if (isWechatPayCanceled(error)) {
      await preservePendingOrderAfterWechatCancel(currentOrder);
    }

    if (isWechatPayPendingConfirmationError(error)) {
      const confirmedOrder = await waitForConfirmedPayment(currentOrder);

      if (confirmedOrder) {
        debugOrder('pay order confirmed by server', {
          orderId: confirmedOrder.orderId,
          status: confirmedOrder.status,
        });
        return confirmedOrder;
      }
    }

    throw new PendingPaymentOrderError(
      currentOrder.orderId,
      { paymentCanceled: isWechatPayCanceled(error) }
    );
  }

  const now = new Date().toISOString();
  const finalOrder = attachDraftIdToOrder(
    {
      ...currentOrder,
      status: 'pending-shipment',
      paidAt: currentOrder.paidAt ?? now,
      updatedAt: now,
    },
    currentOrder.product.draftId
  );
  await mergeOrdersIntoCache([finalOrder]);
  notifyOrderRecordUpdated(finalOrder);
  debugOrder('pay order wechat pay succeeded', {
    orderId: finalOrder.orderId,
    extraInfo: getWechatPayResultExtraInfo(wechatPayResult),
  });
  return finalOrder;
}

export async function updateOrderAddress(orderId: string, address: OrderAddressSnapshot) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;

  if (!currentOrder) {
    return null;
  }

  if (!canUpdateOrderAddress(currentOrder)) {
    throw new Error('该订单收货地址仅可修改一次，当前已达到修改上限。');
  }

  if (!getAccessToken()) {
    throw new Error('请先登录后再修改收货地址。');
  }

  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (remoteIdentifier === undefined) {
    throw new Error('当前订单缺少远端主键，无法修改收货地址。');
  }

  const normalizedAddress = normalizeAddress(address);

  if (!normalizedAddress) {
    throw new Error('收货地址不能为空。');
  }
  try {
    const result = await orderApi.updateDeliveryInfo({
      pkId: remoteIdentifier,
      recipient: normalizedAddress.recipientName,
      recipientPhone: normalizePhoneNumber(normalizedAddress.phone),
      address: `${normalizedAddress.region}${normalizedAddress.addressLine}`.trim(),
    });

    unwrapApiResult(result, {
      allowEmpty: true,
      fallbackMessage: '修改收货地址失败。',
    });
  } catch (error) {
    // Production may have started between rendering the action and submitting it.
    // Refresh so UI immediately obeys the server-authoritative status/count.
    await refreshOrderByIdentity(currentOrder);
    throw error;
  }

  const nextOrder = normalizeOrderRecord({
    ...currentOrder,
    address: normalizedAddress,
    addressUpdateNum: (currentOrder.addressUpdateNum ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  });

  await mergeOrdersIntoCache([nextOrder]);
  notifyOrderRecordUpdated(nextOrder);
  // The write endpoint is the success boundary. A delayed detail query must not turn a
  // completed address update into a false user-facing failure.
  void refreshOrderByIdentity(nextOrder).then((refreshedOrder) => {
    if (refreshedOrder) {
      notifyOrderRecordUpdated(refreshedOrder);
    }
  });
  return nextOrder;
}

export async function cancelPendingPaymentOrder(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (!currentOrder || !getAccessToken() || remoteIdentifier === undefined) {
    throw new Error('当前订单缺少远端主键，无法取消。');
  }

  const result = await orderApi.cancel(remoteIdentifier);

  unwrapApiResult(result, {
    allowEmpty: true,
    fallbackMessage: '取消订单失败。',
  });

  // Explicit order cancellation is different from closing the WeChat pay sheet.
  // Remove the payment-cancel hand-off guard so every subsequent server refresh can
  // accept orderStatus=5 instead of forcing it back to pending-payment.
  clearRecentWechatPaymentCancellation(currentOrder);

  for (const delayMs of ORDER_CANCELLATION_CONFIRMATION_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await wait(delayMs);
    }

    const refreshedOrder = await refreshOrderByIdentity(currentOrder);
    if (refreshedOrder?.status === 'cancelled') {
      return refreshedOrder;
    }
  }

  throw new Error('订单取消状态同步中，请稍后下拉刷新确认。');
}

export async function requestOrderRefund(orderId: string, reason = '申请退款') {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = resolveRemoteOrderIdentifier(currentOrder);

  if (!currentOrder || !getAccessToken() || !remoteIdentifier || !/^\d+$/.test(String(remoteIdentifier))) {
    throw new Error('当前订单缺少远端主键，无法申请退款。');
  }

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

  const refreshedOrder = await refreshOrderByIdentity(currentOrder);

  if (!refreshedOrder) {
    throw new Error('退款申请已提交，但订单状态未同步成功，请刷新后确认。');
  }

  return refreshedOrder;
}

export async function confirmOrderReceived(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (!currentOrder || !getAccessToken() || remoteIdentifier === undefined) {
    throw new Error('当前订单缺少远端主键，无法确认收货。');
  }

  const result = await orderApi.confirmReceipt(remoteIdentifier);

  unwrapApiResult(result, {
    allowEmpty: true,
    fallbackMessage: '确认收货失败。',
  });

  const refreshedOrder = await refreshOrderByIdentity(currentOrder);

  if (!refreshedOrder) {
    throw new Error('确认收货成功，但订单状态未同步成功，请刷新后确认。');
  }

  return refreshedOrder;
}

export async function submitOrderReview(orderId: string, input: SubmitOrderReviewInput) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = resolveRemoteOrderIdentifier(currentOrder);
  if (!currentOrder || !getAccessToken() || !remoteIdentifier || !/^\d+$/.test(String(remoteIdentifier))) {
    throw new Error('当前订单缺少远端主键，无法提交评价。');
  }

  await uploadOrderReviewImages(input);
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

  const refreshedOrder = await refreshOrderByIdentity(currentOrder);

  if (!refreshedOrder) {
    throw new Error('评价提交成功，但订单状态未同步成功，请刷新后确认。');
  }

  return refreshedOrder;
}

export async function deleteOrder(orderId: string) {
  const currentOrders = await readStoredOrderRecords();
  const currentOrder = currentOrders.find((order) => order.orderId === orderId) ?? null;
  const remoteIdentifier = toApiId(resolveRemoteOrderIdentifier(currentOrder));

  if (!currentOrder || !getAccessToken() || remoteIdentifier === undefined) {
    throw new Error('当前订单缺少远端主键，无法删除。');
  }

  const result = await orderApi.deleteById(remoteIdentifier);

  unwrapApiResult(result, {
    allowEmpty: true,
    fallbackMessage: '删除订单失败。',
  });

  const nextOrders = (await readStoredOrderRecords()).filter((order) => order.orderId !== orderId);
  await saveOrderRecords(nextOrders);
  return nextOrders;
}
