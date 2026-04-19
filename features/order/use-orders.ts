import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import type { CreateOrderInput, OrderRecord, SubmitOrderReviewInput } from './types';
import {
  cancelPendingPaymentOrder,
  confirmOrderReceived,
  createPaidOrder,
  deleteOrder,
  loadOrderRecords,
  payOrder,
  requestOrderRefund,
  submitOrderReview,
  updateOrderAddress,
} from './repository';
import type { OrderAddressSnapshot } from './types';

export function useOrders() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const ordersRef = useRef<OrderRecord[] | null>(null);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const shouldKeepCurrentContent = options?.silent && ordersRef.current && ordersRef.current.length > 0;

    if (!shouldKeepCurrentContent) {
      setLoading(true);
    }

    try {
      const nextOrders = await loadOrderRecords();
      setOrders(nextOrders);
      return nextOrders;
    } finally {
      if (!shouldKeepCurrentContent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh({ silent: true });
    }, [refresh])
  );

  const mutate = useCallback(async (runner: () => Promise<OrderRecord[] | OrderRecord | null>) => {
    setLoading(true);

    try {
      const result = await runner();
      const nextOrders = await loadOrderRecords();
      setOrders(nextOrders);
      return result;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    orders,
    loading,
    refresh,
    createOrder: (input: CreateOrderInput) => mutate(() => createPaidOrder(input)),
    payOrder: (orderId: string) => mutate(() => payOrder(orderId)),
    updateAddress: (orderId: string, address: OrderAddressSnapshot) => mutate(() => updateOrderAddress(orderId, address)),
    cancelOrder: (orderId: string) => mutate(() => cancelPendingPaymentOrder(orderId)),
    requestRefund: (orderId: string) => mutate(() => requestOrderRefund(orderId)),
    confirmReceived: (orderId: string) => mutate(() => confirmOrderReceived(orderId)),
    submitReview: (orderId: string, input: SubmitOrderReviewInput) => mutate(() => submitOrderReview(orderId, input)),
    deleteOrder: (orderId: string) => mutate(() => deleteOrder(orderId)),
  };
}
