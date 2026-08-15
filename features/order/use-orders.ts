import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import { getCachedGeneralSetting, loadGeneralSetting } from '@/features/general-setting/repository';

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
import { applyOrderPaymentDeadline } from './payment-deadline';

function getErrorMessage(error: unknown, fallback = '订单数据同步失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback;
}

export function useOrders() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const ordersRef = useRef<OrderRecord[] | null>(null);

  const applyConfiguredPaymentDeadline = useCallback(async (nextOrders: OrderRecord[]) => {
    let closeWaitTime = getCachedGeneralSetting()?.closeWaitTime;

    try {
      closeWaitTime = (await loadGeneralSetting()).closeWaitTime ?? closeWaitTime;
    } catch {
      // 订单数据不能因为系统配置暂时不可用而阻塞；helper 会回退 15 分钟。
    }

    return applyOrderPaymentDeadline(nextOrders, closeWaitTime);
  }, []);

  const loadConfiguredOrders = useCallback(async () => {
    return applyConfiguredPaymentDeadline(await loadOrderRecordsRepo());
  }, [applyConfiguredPaymentDeadline]);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() =>
    subscribeToOrderRecordUpdates((nextOrder) => {
      const configuredOrder = applyOrderPaymentDeadline(
        [nextOrder],
        getCachedGeneralSetting()?.closeWaitTime
      )[0];

      setOrders((current) => {
        const existing = current.some((order) => order.orderId === configuredOrder.orderId);

        return existing
          ? current.map((order) =>
              order.orderId === configuredOrder.orderId ? configuredOrder : order
            )
          : [configuredOrder, ...current];
      });
    }), []);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const shouldKeepCurrentContent = options?.silent && ordersRef.current && ordersRef.current.length > 0;

    if (!shouldKeepCurrentContent) {
      setLoading(true);
    }

    try {
      const nextOrders = await loadConfiguredOrders();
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
  }, [loadConfiguredOrders]);

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh({ silent: true }).catch(() => undefined);
    }, [refresh])
  );

  const upsertOrder = useCallback((nextOrder: OrderRecord) => {
    const configuredOrder = applyOrderPaymentDeadline(
      [nextOrder],
      getCachedGeneralSetting()?.closeWaitTime
    )[0];

    setOrders((current) =>
      current.some((order) => order.orderId === configuredOrder.orderId)
        ? current.map((order) =>
            order.orderId === configuredOrder.orderId ? configuredOrder : order
          )
        : [configuredOrder, ...current]
    );
  }, []);

  const syncOrdersInBackground = useCallback(() => {
    void loadConfiguredOrders()
      .then((nextOrders) => {
        setOrders(nextOrders);
        setErrorMessage('');
      })
      .catch(() => undefined);
  }, [loadConfiguredOrders]);

  const mutate = useCallback(async (runner: () => Promise<OrderRecord[] | OrderRecord | null>) => {
    setLoading(true);

    try {
      const result = await runner();
      const nextOrders = await loadConfiguredOrders();
      setOrders(nextOrders);
      setErrorMessage('');
      return result;
    } catch (error) {
      throw error;
    } finally {
      setLoading(false);
    }
  }, [loadConfiguredOrders]);

  const refreshDetail = useCallback(async (orderId: string) => {
    setLoading(true);

    try {
      const nextOrder = await refreshOrderDetailRepo(orderId);
      const configuredOrders = nextOrder
        ? await applyConfiguredPaymentDeadline([nextOrder])
        : [];
      const configuredOrder = configuredOrders[0];

      if (configuredOrder) {
        setOrders((current) =>
          current.some((order) => order.orderId === configuredOrder.orderId)
            ? current.map((order) => (order.orderId === configuredOrder.orderId ? configuredOrder : order))
            : [configuredOrder, ...current]
        );
      }

      setErrorMessage('');
      return configuredOrder ?? null;
    } catch (error) {
      setErrorMessage(getErrorMessage(error, '获取订单详情失败，请稍后重试'));
      throw error;
    } finally {
      setLoading(false);
    }
  }, [applyConfiguredPaymentDeadline]);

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
