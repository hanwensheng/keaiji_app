import type { OrderRecord } from './types';

/** 后端未配置订单关闭时间时的产品默认值。 */
export const DEFAULT_ORDER_CLOSE_WAIT_TIME_MINUTES = 15;

function parseTimestamp(value?: string) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : timestamp;
}

export function normalizeOrderCloseWaitTimeMinutes(value?: number) {
  return Number.isFinite(value) && value && value > 0
    ? Math.floor(value)
    : DEFAULT_ORDER_CLOSE_WAIT_TIME_MINUTES;
}

export function resolveOrderPaymentDeadlineAt(
  createdAt?: string,
  closeWaitTimeMinutes?: number
) {
  const createdAtTimestamp = parseTimestamp(createdAt);

  if (createdAtTimestamp === null) {
    return undefined;
  }

  const waitTimeMinutes = normalizeOrderCloseWaitTimeMinutes(closeWaitTimeMinutes);
  return new Date(createdAtTimestamp + waitTimeMinutes * 60 * 1000).toISOString();
}

/**
 * 订单列表和详情共用同一截止时间计算，避免两处分别解释后端字段。
 * 订单详情的 closeTime 不参与计算。
 */
export function applyOrderPaymentDeadline(
  orders: OrderRecord[],
  closeWaitTimeMinutes?: number
) {
  return orders.map((order) => {
    if (order.status !== 'pending-payment') {
      return order;
    }

    return {
      ...order,
      paymentDeadlineAt: resolveOrderPaymentDeadlineAt(order.createdAt, closeWaitTimeMinutes),
    };
  });
}
