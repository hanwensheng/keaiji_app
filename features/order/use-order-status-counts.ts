import { useCallback, useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';

import { EMPTY_ORDER_STATUS_COUNTS, loadOrderStatusCounts } from './repository';
import type { OrderStatusCounts } from './types';

/**
 * 「我的」页订单角标数量。
 * 走独立的计数接口，避免为了几个数字请求整个订单列表；
 * 每次聚焦刷新一次，保证从订单页返回后角标是新的。
 */
export function useOrderStatusCounts() {
  const [counts, setCounts] = useState<OrderStatusCounts>(EMPTY_ORDER_STATUS_COUNTS);
  const isFocused = useIsFocused();

  const refresh = useCallback(async () => {
    try {
      setCounts(await loadOrderStatusCounts());
    } catch {
      // 角标属于次要信息，失败时保留上一次的数字，不打扰用户。
    }
  }, []);

  useEffect(() => {
    if (!isFocused) {
      return;
    }

    void refresh();
  }, [isFocused, refresh]);

  return counts;
}
