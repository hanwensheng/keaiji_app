import { useEffect, useState } from 'react';

import type { OrderRecord, OrderStatus } from './types';

const ORDER_STATUS_TICK_INTERVAL_MS = 1000;
const ORDER_PAYMENT_EXPIRATION_FALLBACK_MS = 5 * 60 * 1000;

type PaymentDeadlineOrder = Pick<OrderRecord, 'createdAt' | 'paymentDeadlineAt' | 'status'>;

export function resolveOrderPaymentDeadlineTimestamp(order: PaymentDeadlineOrder) {
  if (order.paymentDeadlineAt) {
    const deadlineTimestamp = Date.parse(order.paymentDeadlineAt);

    if (!Number.isNaN(deadlineTimestamp)) {
      return deadlineTimestamp;
    }
  }

  const createdAtTimestamp = Date.parse(order.createdAt);

  if (Number.isNaN(createdAtTimestamp)) {
    return null;
  }

  return createdAtTimestamp + ORDER_PAYMENT_EXPIRATION_FALLBACK_MS;
}

export function isOrderPaymentExpired(order: PaymentDeadlineOrder) {
  if (order.status !== 'pending-payment') {
    return false;
  }

  const deadlineTimestamp = resolveOrderPaymentDeadlineTimestamp(order);
  return deadlineTimestamp !== null && deadlineTimestamp <= Date.now();
}

export function getDisplayOrderStatus(order: PaymentDeadlineOrder): OrderStatus {
  return isOrderPaymentExpired(order) ? 'closed' : order.status;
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
