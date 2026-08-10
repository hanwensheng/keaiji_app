import { useEffect, useState } from 'react';

import type { OrderRecord, OrderStatus, OrderTabKey } from './types';
import {
  DEFAULT_ORDER_CLOSE_WAIT_TIME_MINUTES,
  resolveOrderPaymentDeadlineAt,
} from './payment-deadline';

const ORDER_STATUS_TICK_INTERVAL_MS = 1000;

type PaymentDeadlineOrder = Pick<
  OrderRecord,
  'createdAt' | 'paymentDeadlineAt' | 'status' | 'logisticsSummary' | 'logisticsDetail'
>;

function resolveCachedRefundStatus(order: PaymentDeadlineOrder): Extract<OrderStatus, 'refunding' | 'refunded'> | null {
  const description = `${order.logisticsSummary ?? ''} ${order.logisticsDetail ?? ''}`.toLowerCase();

  if (description.includes('退款中') || description.includes('refund-pending') || description.includes('refunding')) {
    return 'refunding';
  }

  if (description.includes('已退款') || description.includes('退款成功') || description.includes('refunded') || description.includes('refund')) {
    return 'refunded';
  }

  return null;
}

export function resolveOrderPaymentDeadlineTimestamp(order: PaymentDeadlineOrder) {
  if (order.paymentDeadlineAt) {
    const configuredDeadlineTimestamp = Date.parse(order.paymentDeadlineAt);

    if (!Number.isNaN(configuredDeadlineTimestamp)) {
      return configuredDeadlineTimestamp;
    }
  }

  const deadlineAt = resolveOrderPaymentDeadlineAt(order.createdAt);
  if (deadlineAt) {
    const deadlineTimestamp = Date.parse(deadlineAt);

    if (!Number.isNaN(deadlineTimestamp)) {
      return deadlineTimestamp;
    }
  }

  const createdAtTimestamp = Date.parse(order.createdAt);

  if (Number.isNaN(createdAtTimestamp)) {
    return null;
  }

  return createdAtTimestamp + DEFAULT_ORDER_CLOSE_WAIT_TIME_MINUTES * 60 * 1000;
}

export function isOrderPaymentExpired(order: PaymentDeadlineOrder) {
  if (order.status !== 'pending-payment') {
    return false;
  }

  const deadlineTimestamp = resolveOrderPaymentDeadlineTimestamp(order);
  return deadlineTimestamp !== null && deadlineTimestamp <= Date.now();
}

export function getDisplayOrderStatus(order: PaymentDeadlineOrder): OrderStatus {
  // Older local snapshots flattened refund statuses into `closed`. Restore the
  // status from persisted service text until the next server refresh replaces it.
  if (order.status === 'closed') {
    const cachedRefundStatus = resolveCachedRefundStatus(order);

    if (cachedRefundStatus) {
      return cachedRefundStatus;
    }
  }

  return isOrderPaymentExpired(order) ? 'closed' : order.status;
}

/**
 * 订单删除只对产品定义的三个终态开放。
 * 退款中与已退款都需要保留订单记录，因此不能复用“交易关闭”的删除入口。
 */
export function canDeleteOrderByStatus(status: OrderStatus) {
  return status === 'completed' || status === 'cancelled' || status === 'closed';
}

/**
 * 微信返回后只要订单已越过待支付阶段，就不能再提示用户“仍为待支付”。
 * 退款状态也说明支付曾被服务端确认，只是订单随后进入了退款链路。
 */
export function isPaymentConfirmedOrderStatus(status?: OrderStatus | null) {
  return (
    status === 'pending-shipment' ||
    status === 'pending-receive' ||
    status === 'completed' ||
    status === 'refunding' ||
    status === 'refunded'
  );
}

export function getOrderTabForStatus(status?: OrderStatus | null): OrderTabKey {
  if (
    status === 'pending-payment' ||
    status === 'pending-shipment' ||
    status === 'pending-receive' ||
    status === 'completed'
  ) {
    return status;
  }

  return 'all';
}

export function getPaymentConfirmedMessage(status?: OrderStatus | null) {
  if (status === 'pending-shipment') {
    return '支付成功，订单已进入待发货';
  }

  if (status === 'refunding' || status === 'refunded') {
    return '支付结果已确认，订单状态已更新';
  }

  return '支付成功，订单状态已更新';
}

export function useOrderStatusClock(enabled = true) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const timer = setInterval(() => {
      setNow(Date.now());
    }, ORDER_STATUS_TICK_INTERVAL_MS);

    return () => {
      clearInterval(timer);
    };
  }, [enabled]);

  return now;
}
