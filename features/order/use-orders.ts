import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import type { CreateOrderInput, OrderAddressSnapshot, OrderRecord, SubmitOrderReviewInput } from './types';
import {
  cancelPendingPaymentOrder as cancelPendingPaymentOrderRepo,
  confirmOrderReceived as confirmOrderReceivedRepo,
  createPaidOrder as createPaidOrderRepo,
  deleteOrder as deleteOrderRepo,
  loadOrderRecords as loadOrderRecordsRepo,
  payOrder as payOrderRepo,
  refreshOrderDetail as refreshOrderDetailRepo,
  requestOrderRefund as requestOrderRefundRepo,
  subscribeToOrderRecordUpdates,
  submitOrderReview as submitOrderReviewRepo,
  updateOrderAddress as updateOrderAddressRepo,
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

  useEffect(() =>
    subscribeToOrderRecordUpdates((nextOrder) => {
      setOrders((current) =>
        current.map((order) => (order.orderId === nextOrder.orderId ? nextOrder : order))
      );
    }), []);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const shouldKeepCurrentContent = options?.silent && ordersRef.current && ordersRef.current.length > 0;

    if (!shouldKeepCurrentContent) {
      setLoading(true);
    }

    try {
      const nextOrders = await loadOrderRecordsRepo();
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

  const upsertOrder = useCallback((nextOrder: OrderRecord) => {
    setOrders((current) =>
      current.some((order) => order.orderId === nextOrder.orderId)
        ? current.map((order) => (order.orderId === nextOrder.orderId ? nextOrder : order))
        : [nextOrder, ...current]
    );
  }, []);

  const syncOrdersInBackground = useCallback(() => {
    void loadOrderRecordsRepo()
      .then((nextOrders) => {
        setOrders(nextOrders);
        setErrorMessage('');
      })
      .catch(() => undefined);
  }, []);

  const mutate = useCallback(async (runner: () => Promise<OrderRecord[] | OrderRecord | null>) => {
    setLoading(true);

    try {
      const result = await runner();
      const nextOrders = await loadOrderRecordsRepo();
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
      const nextOrder = await refreshOrderDetailRepo(orderId);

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

  const runFastMutation = useCallback(
    async (runner: () => Promise<OrderRecord[] | OrderRecord | null>) => {
      setLoading(true);

      try {
        const result = await runner();

        if (result && !Array.isArray(result)) {
          upsertOrder(result);
        }

        setErrorMessage('');
        syncOrdersInBackground();
        return result;
      } finally {
        setLoading(false);
      }
    },
    [syncOrdersInBackground, upsertOrder]
  );

  return {
    orders,
    loading,
    errorMessage,
    refresh,
    refreshDetail,
    createOrder: (input: CreateOrderInput) => runFastMutation(() => createPaidOrderRepo(input)),
    payOrder: (orderId: string) => runFastMutation(() => payOrderRepo(orderId)),
    updateAddress: (orderId: string, address: OrderAddressSnapshot) =>
      mutate(() => updateOrderAddressRepo(orderId, address)),
    cancelOrder: (orderId: string) => mutate(() => cancelPendingPaymentOrderRepo(orderId)),
    requestRefund: (orderId: string, reason?: string) => mutate(() => requestOrderRefundRepo(orderId, reason)),
    confirmReceived: (orderId: string) => mutate(() => confirmOrderReceivedRepo(orderId)),
    submitReview: (orderId: string, input: SubmitOrderReviewInput) =>
      mutate(() => submitOrderReviewRepo(orderId, input)),
    deleteOrder: (orderId: string) => mutate(() => deleteOrderRepo(orderId)),
  };
}
