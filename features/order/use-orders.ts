import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import { getCachedGeneralSetting, loadGeneralSetting } from '@/features/general-setting/repository';

import type { CreateOrderInput, OrderAddressSnapshot, OrderRecord, SubmitOrderReviewInput } from './types';
import {
  cancelPendingPaymentOrder as cancelPendingPaymentOrderRepo,
  confirmOrderReceived as confirmOrderReceivedRepo,
  createPaidOrder as createPaidOrderRepo,
  deleteOrder as deleteOrderRepo,
  loadCachedOrderRecords,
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

/**
 * 订单数据 Hook。
 *
 * 默认加载订单列表（远端第一页 + 本地快照合并），适用于“要在一批订单里查某条”的场景。
 * 传 `{ orderDetailId }` 时进入单条模式：只按该订单号查询，不再请求整个订单列表；
 * `orderDetailId` 为空表示当前场景不需要订单（例如草稿下单入口），直接返回空列表。
 */
export function useOrders(options?: { orderDetailId?: string | null }) {
  const isDetailMode = options !== undefined;
  const orderDetailId = options?.orderDetailId ?? null;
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
    if (!isDetailMode) {
      return applyConfiguredPaymentDeadline(await loadOrderRecordsRepo());
    }

    if (!orderDetailId) {
      return [] as OrderRecord[];
    }

    try {
      const detailOrder = await refreshOrderDetailRepo(orderDetailId);
      return detailOrder ? applyConfiguredPaymentDeadline([detailOrder]) : [];
    } catch {
      // 单条模式下“查不到该订单”是正常结果（例如删除订单后重新查询必然查不到），
      // 不能当作失败向上抛，否则会把“订单已删除”等成功操作覆盖成错误提示。
      // 同时回退本地缓存的同一条订单，避免网络异常时整页空白。
      const cachedOrder =
        (await loadCachedOrderRecords()).find((order) => order.orderId === orderDetailId) ?? null;

      return cachedOrder ? applyConfiguredPaymentDeadline([cachedOrder]) : [];
    }
  }, [applyConfiguredPaymentDeadline, isDetailMode, orderDetailId]);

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
