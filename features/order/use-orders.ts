import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import type { CreateOrderInput, OrderAddressSnapshot, OrderRecord, SubmitOrderReviewInput } from './types';
import {
  cancelPendingPaymentOrder,
  confirmOrderReceived,
  createPaidOrder,
  deleteOrder,
  loadOrderRecords,
  payOrder,
  refreshOrderDetail,
  requestOrderRefund,
  submitOrderReview,
  updateOrderAddress,
} from './repository';

function getErrorMessage(error: unknown, fallback = '订单数据同步失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback;
}

export function useOrders() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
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
      setErrorMessage('');
      return nextOrders;
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
      throw error;
    } finally {
      if (!shouldKeepCurrentContent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh({ silent: true }).catch(() => undefined);
    }, [refresh])
  );

  const mutate = useCallback(async (runner: () => Promise<OrderRecord[] | OrderRecord | null>) => {
    setLoading(true);

    try {
      const result = await runner();
      const nextOrders = await loadOrderRecords();
      setOrders(nextOrders);
      setErrorMessage('');
      return result;
    } catch (error) {
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshDetail = useCallback(async (orderId: string) => {
    setLoading(true);

    try {
      const nextOrder = await refreshOrderDetail(orderId);

      if (nextOrder) {
        setOrders((current) =>
          current.some((order) => order.orderId === nextOrder.orderId)
            ? current.map((order) => (order.orderId === nextOrder.orderId ? nextOrder : order))
            : [nextOrder, ...current]
        );
      }

      setErrorMessage('');
      return nextOrder;
    } catch (error) {
      setErrorMessage(getErrorMessage(error, '获取订单详情失败，请稍后重试'));
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    orders,
    loading,
    errorMessage,
    refresh,
    refreshDetail,
    createOrder: (input: CreateOrderInput) => mutate(() => createPaidOrder(input)),
    payOrder: (orderId: string) => mutate(() => payOrder(orderId)),
    updateAddress: (orderId: string, address: OrderAddressSnapshot) => mutate(() => updateOrderAddress(orderId, address)),
    cancelOrder: (orderId: string) => mutate(() => cancelPendingPaymentOrder(orderId)),
    requestRefund: (orderId: string, reason?: string) => mutate(() => requestOrderRefund(orderId, reason)),
    confirmReceived: (orderId: string) => mutate(() => confirmOrderReceived(orderId)),
    submitReview: (orderId: string, input: SubmitOrderReviewInput) => mutate(() => submitOrderReview(orderId, input)),
    deleteOrder: (orderId: string) => mutate(() => deleteOrder(orderId)),
  };
}
