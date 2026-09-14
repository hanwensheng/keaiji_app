import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';

import { getCachedGeneralSetting, loadGeneralSetting } from '@/features/general-setting/repository';

import { getDisplayOrderStatus, getOrderTabForStatus } from './display-status';
import { applyOrderPaymentDeadline } from './payment-deadline';
import {
  cancelPendingPaymentOrder,
  confirmOrderReceived,
  deleteOrder as deleteOrderRepo,
  loadRemoteOrderPage,
  payOrder as payOrderRepo,
  requestOrderRefund,
} from './repository';
import type { OrderRecord, OrderTabKey } from './types';

/** 订单列表每页条数（服务端 pageSize）。 */
export const ORDER_LIST_PAGE_SIZE = 10;

/**
 * 订单 tab → 服务端 orderStatus 筛选值（all 不传 = 全部）。
 * 取值必须与后端订单状态枚举一致，切换 tab 时由服务端筛选而不是前端过滤。
 */
const ORDER_TAB_STATUS_FILTER: Record<OrderTabKey, number | undefined> = {
  all: undefined,
  'pending-payment': 0,
  'pending-shipment': 3,
  'pending-receive': 4,
  completed: 1,
};

export function getOrderStatusFilterForTab(tab: OrderTabKey) {
  return ORDER_TAB_STATUS_FILTER[tab];
}

/**
 * 关闭时长是后台配置，App 运行期间基本不变，只用于待付款订单的关闭倒计时。
 * 因此已有缓存就直接复用，不再每次翻页都请求配置接口；只有拿不到配置时才拉一次。
 */
async function resolveCloseWaitTime() {
  const cachedCloseWaitTime = getCachedGeneralSetting()?.closeWaitTime;

  if (cachedCloseWaitTime !== undefined) {
    return cachedCloseWaitTime;
  }

  try {
    return (await loadGeneralSetting()).closeWaitTime;
  } catch {
    // 系统配置暂时不可用不能阻塞订单列表，倒计时按产品默认值兜底。
    return undefined;
  }
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '订单数据同步失败，请稍后重试';
}

/**
 * 订单列表分页数据源：服务端 tab 过滤 + 逐页加载。
 *
 * 加载入口只有一个（下方 effect）：首次聚焦/切 tab 拉第一页，重新聚焦保留已加载页静默刷新。
 * 这样不存在"挂载 effect 与聚焦 effect 同时发请求"的问题，也就不需要请求去重这类补偿逻辑，
 * 每个请求用递增的 requestId 排序，晚到的旧响应直接丢弃。
 *
 * 与 useOrders（全量列表，供详情/复购按 orderId 找单条订单）职责分离，
 * 避免"列表只有当前 tab 的 10 条"时其他页面找不到目标订单。
 */
export function usePagedOrders(activeTab: OrderTabKey) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const orderStatus = ORDER_TAB_STATUS_FILTER[activeTab];
  const isFocused = useIsFocused();
  const pageRef = useRef(1);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const refreshingRef = useRef(false);
  const hasLoadedOnceRef = useRef(false);
  const lastTabRef = useRef(activeTab);

  const fetchPage = useCallback(
    async (pageNum: number) => {
      const closeWaitTime = await resolveCloseWaitTime();

      return applyOrderPaymentDeadline(
        await loadRemoteOrderPage({ orderStatus, pageNum, pageSize: ORDER_LIST_PAGE_SIZE }),
        closeWaitTime
      );
    },
    [orderStatus]
  );

  /** 拉第一页并重置分页（首次进入、切 tab、下拉刷新）。 */
  const loadFirstPage = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);

    try {
      const pageOrders = await fetchPage(1);

      if (requestId !== requestIdRef.current) {
        return;
      }

      setOrders(pageOrders);
      setHasMore(pageOrders.length === ORDER_LIST_PAGE_SIZE);
      setErrorMessage('');
      pageRef.current = 1;
      hasLoadedOnceRef.current = true;
    } catch (error) {
      if (requestId === requestIdRef.current) {
        setErrorMessage(getErrorMessage(error));
      }
      throw error;
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [fetchPage]);

  /**
   * 按已加载页数重新拉取（1..N），保持用户当前的下拉深度。
   * 只用在下拉刷新与重新聚焦：只刷第一页会把已加载的第 2、3 页丢掉。
   */
  const reloadLoadedPages = useCallback(async () => {
    const pageCount = Math.max(1, pageRef.current);
    const requestId = ++requestIdRef.current;

    try {
      const pages: OrderRecord[][] = [];

      for (let page = 1; page <= pageCount; page += 1) {
        pages.push(await fetchPage(page));
      }

      if (requestId !== requestIdRef.current) {
        return;
      }

      const lastPage = pages[pages.length - 1] ?? [];
      setOrders(pages.flat());
      setHasMore(lastPage.length === ORDER_LIST_PAGE_SIZE);
      setErrorMessage('');
      hasLoadedOnceRef.current = true;
    } catch (error) {
      if (requestId === requestIdRef.current) {
        setErrorMessage(getErrorMessage(error));
      }
      throw error;
    }
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || loading || !hasMore) {
      return;
    }

    loadingMoreRef.current = true;
    setLoadingMore(true);
    const requestId = ++requestIdRef.current;
    const nextPage = pageRef.current + 1;

    try {
      const pageOrders = await fetchPage(nextPage);

      if (requestId !== requestIdRef.current) {
        return;
      }

      setOrders((current) => {
        const loadedOrderIds = new Set(current.map((order) => order.orderId));
        return [...current, ...pageOrders.filter((order) => !loadedOrderIds.has(order.orderId))];
      });
      setHasMore(pageOrders.length === ORDER_LIST_PAGE_SIZE);
      setErrorMessage('');
      pageRef.current = nextPage;
    } catch (error) {
      if (requestId === requestIdRef.current) {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [fetchPage, hasMore, loading]);

  const refresh = useCallback(async () => {
    if (refreshingRef.current) {
      return;
    }

    refreshingRef.current = true;
    setRefreshing(true);

    try {
      await loadFirstPage();
    } catch {
      // errorMessage 已写入，由页面统一 toast。
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [loadFirstPage]);

  // 唯一的加载入口：首次聚焦拉第一页，切 tab 重置并重新拉第一页，重新聚焦保留已加载页静默刷新。
  useEffect(() => {
    if (!isFocused) {
      return;
    }

    const isTabChange = lastTabRef.current !== activeTab;
    lastTabRef.current = activeTab;

    if (isTabChange) {
      pageRef.current = 1;
      setOrders([]);
      void loadFirstPage().catch(() => undefined);
      return;
    }

    if (!hasLoadedOnceRef.current) {
      void loadFirstPage().catch(() => undefined);
      return;
    }

    void reloadLoadedPages().catch(() => undefined);
  }, [activeTab, isFocused, loadFirstPage, reloadLoadedPages]);

  /**
   * 订单操作由服务端返回单条订单作为事实：就地更新列表。
   * 状态变化后已不属于当前 tab 的订单直接移除（例如待付款支付成功后离开“待付款”）。
   * 不使用“重新拉第一页”，否则会把用户已上拉加载的后续页丢掉。
   */
  const applyOrderMutationResult = useCallback(
    (nextOrder: OrderRecord) => {
      const belongsToCurrentTab =
        activeTab === 'all' || getOrderTabForStatus(getDisplayOrderStatus(nextOrder)) === activeTab;

      setOrders((current) => {
        const hasOrder = current.some((order) => order.orderId === nextOrder.orderId);

        if (!belongsToCurrentTab) {
          return hasOrder ? current.filter((order) => order.orderId !== nextOrder.orderId) : current;
        }

        // 未加载的订单不插入列表：它的分页位置未知，强行插入会打乱分页顺序。
        return hasOrder
          ? current.map((order) => (order.orderId === nextOrder.orderId ? nextOrder : order))
          : current;
      });
    },
    [activeTab]
  );

  const runOrderAction = useCallback(
    async <T,>(runner: () => Promise<T>) => {
      const result = await runner();

      if (result && typeof result === 'object' && !Array.isArray(result) && 'orderId' in result) {
        applyOrderMutationResult(result as unknown as OrderRecord);
      }

      return result;
    },
    [applyOrderMutationResult]
  );

  const removeOrder = useCallback(async (orderId: string) => {
    const result = await deleteOrderRepo(orderId);
    setOrders((current) => current.filter((order) => order.orderId !== orderId));
    return result;
  }, []);

  return {
    orders,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    errorMessage,
    refresh,
    loadMore,
    payOrder: (orderId: string) => runOrderAction(() => payOrderRepo(orderId)),
    cancelOrder: (orderId: string) => runOrderAction(() => cancelPendingPaymentOrder(orderId)),
    requestRefund: (orderId: string, reason?: string) =>
      runOrderAction(() => requestOrderRefund(orderId, reason)),
    confirmReceived: (orderId: string) => runOrderAction(() => confirmOrderReceived(orderId)),
    deleteOrder: (orderId: string) => removeOrder(orderId),
  };
}
