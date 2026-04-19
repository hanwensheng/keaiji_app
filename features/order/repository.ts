import AsyncStorage from '@react-native-async-storage/async-storage';

import { normalizePhoneNumber } from '@/features/account';

import type {
  CreateOrderInput,
  OrderAddressSnapshot,
  OrderCouponSnapshot,
  OrderProductSnapshot,
  OrderRecord,
  SubmitOrderReviewInput,
} from './types';

const ORDER_RECORDS_STORAGE_KEY = 'order.records.v1';

function createOrderId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createOrderNo() {
  return `${Date.now()}${Math.floor(Math.random() * 9000 + 1000)}`;
}

function addMinutes(base: Date, minutes: number) {
  return new Date(base.getTime() + minutes * 60 * 1000).toISOString();
}

function addDays(base: Date, days: number) {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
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
        }
      : undefined,
  };
}

function buildMockOrders(): OrderRecord[] {
  const now = new Date();
  const address: OrderAddressSnapshot = {
    id: 'address_default',
    recipientName: '张三',
    phone: '13112341111',
    region: '浙江省 金华市 义乌市',
    addressLine: '和平区万象云熙B座111室',
    isDefault: true,
  };
  const product: OrderProductSnapshot = {
    modelName: 'Iphone 17 promax',
    effectLabel: '双层云悬浮',
    materialLabel: '琉光素肌壳',
    unitSalePrice: 169,
    unitOriginalPrice: 199.99,
  };
  const coupon: OrderCouponSnapshot = {
    id: 'coupon_new_user',
    title: '新人注册礼',
    amountLabel: '新人券',
    subtitle: '无使用门槛',
    expiryText: '23:59:59 后过期',
    discountAmount: 30,
  };

  const mockOrders: OrderRecord[] = [
    {
      orderId: 'order_pending_payment',
      orderNo: createOrderNo(),
      status: 'pending-payment',
      quantity: 1,
      product,
      address,
      coupon,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 30,
      payableAmount: 169,
      paymentMethod: 'wechat',
      paymentDeadlineAt: addMinutes(now, 15),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    {
      orderId: 'order_pending_shipment_1',
      orderNo: createOrderNo(),
      status: 'pending-shipment',
      quantity: 1,
      product,
      address,
      coupon,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 30,
      payableAmount: 169,
      paymentMethod: 'wechat',
      refundDeadlineAt: addMinutes(now, 120),
      estimatedDeliveryText: '预计3月22日(周日)配送',
      logisticsSummary: '定制中',
      createdAt: addDays(now, -1),
      paidAt: addDays(now, -1),
      updatedAt: addDays(now, -1),
    },
    {
      orderId: 'order_pending_shipment_2',
      orderNo: createOrderNo(),
      status: 'pending-shipment',
      quantity: 1,
      product,
      address,
      coupon,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 30,
      payableAmount: 169,
      paymentMethod: 'wechat',
      estimatedDeliveryText: '预计3月22日(周日)配送',
      logisticsSummary: '定制中',
      createdAt: addDays(now, -2),
      paidAt: addDays(now, -2),
      updatedAt: addDays(now, -2),
    },
    {
      orderId: 'order_pending_receive',
      orderNo: createOrderNo(),
      status: 'pending-receive',
      quantity: 1,
      product,
      address,
      coupon,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 30,
      payableAmount: 169,
      paymentMethod: 'wechat',
      estimatedDeliveryText: '预计明天送达',
      logisticsSummary: '运输中',
      logisticsDetail: '【金华市】已离开浙江义乌分拣交付中心,发往辽宁...',
      logisticsSigned: false,
      createdAt: addDays(now, -3),
      paidAt: addDays(now, -3),
      shippedAt: addDays(now, -2),
      updatedAt: addDays(now, -2),
    },
    {
      orderId: 'order_completed_unreviewed',
      orderNo: createOrderNo(),
      status: 'completed',
      quantity: 1,
      product,
      address,
      coupon,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 30,
      payableAmount: 169,
      paymentMethod: 'wechat',
      createdAt: addDays(now, -5),
      paidAt: addDays(now, -5),
      shippedAt: addDays(now, -4),
      completedAt: addDays(now, -3),
      updatedAt: addDays(now, -3),
    },
    {
      orderId: 'order_completed_reviewed',
      orderNo: createOrderNo(),
      status: 'completed',
      quantity: 1,
      product,
      address,
      coupon,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 30,
      payableAmount: 169,
      paymentMethod: 'wechat',
      createdAt: addDays(now, -7),
      paidAt: addDays(now, -7),
      shippedAt: addDays(now, -6),
      completedAt: addDays(now, -5),
      updatedAt: addDays(now, -5),
      review: {
        rating: 4,
        tags: ['包装外观', '产品质量'],
        content: '整体还不错，手感也比较舒服。',
        anonymous: true,
        createdAt: addDays(now, -4),
      },
    },
    {
      orderId: 'order_cancelled',
      orderNo: createOrderNo(),
      status: 'cancelled',
      quantity: 1,
      product,
      address,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 0,
      payableAmount: 169,
      paymentMethod: 'wechat',
      createdAt: addDays(now, -6),
      updatedAt: addDays(now, -6),
    },
    {
      orderId: 'order_closed',
      orderNo: createOrderNo(),
      status: 'closed',
      quantity: 1,
      product,
      address,
      goodsAmount: 199.99,
      shippingFee: 0,
      couponDiscount: 0,
      payableAmount: 169,
      paymentMethod: 'wechat',
      createdAt: addDays(now, -8),
      updatedAt: addDays(now, -8),
    },
  ];

  return mockOrders.map(normalizeOrderRecord);
}

export async function loadOrderRecords() {
  const raw = await AsyncStorage.getItem(ORDER_RECORDS_STORAGE_KEY);

  if (!raw) {
    return buildMockOrders();
  }

  try {
    const parsed = JSON.parse(raw) as OrderRecord[];

    if (!Array.isArray(parsed) || parsed.length === 0) {
      return buildMockOrders();
    }

    return parsed.map(normalizeOrderRecord);
  } catch {
    return buildMockOrders();
  }
}

export async function saveOrderRecords(orders: OrderRecord[]) {
  await AsyncStorage.setItem(ORDER_RECORDS_STORAGE_KEY, JSON.stringify(orders));
  return orders;
}

export async function updateOrderRecords(updater: (current: OrderRecord[]) => OrderRecord[]) {
  const current = await loadOrderRecords();
  const next = updater(current).map(normalizeOrderRecord);
  await saveOrderRecords(next);
  return next;
}

export async function createPaidOrder(input: CreateOrderInput) {
  const now = new Date();
  const goodsAmount = Number((input.product.unitOriginalPrice * input.quantity).toFixed(2));
  const couponDiscount = input.coupon?.discountAmount ?? 0;
  const payableAmount = Number((goodsAmount - couponDiscount).toFixed(2));
  const nextOrder: OrderRecord = normalizeOrderRecord({
    orderId: createOrderId('order'),
    orderNo: createOrderNo(),
    status: 'pending-shipment',
    quantity: input.quantity,
    product: input.product,
    address: input.address,
    coupon: input.coupon,
    goodsAmount,
    shippingFee: 0,
    couponDiscount,
    payableAmount,
    paymentMethod: 'wechat',
    estimatedDeliveryText: '预计3月22日(周日)配送',
    logisticsSummary: '定制中',
    createdAt: now.toISOString(),
    paidAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  await updateOrderRecords((current) => [nextOrder, ...current]);
  return nextOrder;
}

export async function payOrder(orderId: string) {
  const now = new Date().toISOString();

  const nextOrders = await updateOrderRecords((current) =>
    current.map((order) =>
      order.orderId === orderId
        ? {
            ...order,
            status: 'pending-shipment',
            paymentDeadlineAt: undefined,
            refundDeadlineAt: addMinutes(new Date(), 120),
            estimatedDeliveryText: '预计3月22日(周日)配送',
            logisticsSummary: '定制中',
            paidAt: now,
            updatedAt: now,
          }
        : order
    )
  );

  return nextOrders.find((order) => order.orderId === orderId) ?? null;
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

export async function requestOrderRefund(orderId: string) {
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
              createdAt: now,
            },
          }
        : order
    )
  );

  return nextOrders.find((order) => order.orderId === orderId) ?? null;
}

export async function deleteOrder(orderId: string) {
  return updateOrderRecords((current) => current.filter((order) => order.orderId !== orderId));
}
