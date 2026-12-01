import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';

import { showGlobalToast } from '@/components/ui/toast-service';
import {
  CUTOUT_RECHARGE_PAGE_SIZE,
  fetchCutoutRechargeRecordsPage,
  type CutoutRechargeRecord,
} from './index.api';

function dedupeRecords(list: CutoutRechargeRecord[]) {
  const seen = new Set<string>();
  const result: CutoutRechargeRecord[] = [];
  for (const item of list) {
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error && error.message.trim()
    ? error.message
    : '获取充值记录失败，请稍后重试';
}

export function useCutoutRechargeRecordsLogic() {
  const isFocused = useIsFocused();
  const [records, setRecords] = useState<CutoutRechargeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const pageRef = useRef(1);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const refreshingRef = useRef(false);
  const hasLoadedOnceRef = useRef(false);

  const loadFirstPage = useCallback(async (options?: { silent?: boolean }) => {
    const requestId = ++requestIdRef.current;
    if (!options?.silent) {
      setLoading(true);
      setErrorMessage('');
    }

    try {
      const pageRecords = await fetchCutoutRechargeRecordsPage(1, CUTOUT_RECHARGE_PAGE_SIZE);
      if (requestId !== requestIdRef.current) {
        return;
      }

      setRecords(dedupeRecords(pageRecords));
      setHasMore(pageRecords.length === CUTOUT_RECHARGE_PAGE_SIZE);
      setErrorMessage('');
      pageRef.current = 1;
      hasLoadedOnceRef.current = true;
    } catch (error) {
      if (requestId === requestIdRef.current && !options?.silent) {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      if (requestId === requestIdRef.current && !options?.silent) {
        setLoading(false);
      }
    }
  }, []);

  const reloadLoadedPagesSilently = useCallback(async () => {
    const pageCount = Math.max(1, pageRef.current);
    if (pageCount === 1) {
      await loadFirstPage({ silent: true });
      return;
    }

    const requestId = ++requestIdRef.current;
    try {
      const pages: CutoutRechargeRecord[][] = [];
      for (let page = 1; page <= pageCount; page += 1) {
        const pageRecords = await fetchCutoutRechargeRecordsPage(page, CUTOUT_RECHARGE_PAGE_SIZE);
        if (requestId !== requestIdRef.current) {
          return;
        }
        pages.push(pageRecords);
        if (pageRecords.length < CUTOUT_RECHARGE_PAGE_SIZE) {
          break;
        }
      }

      if (requestId !== requestIdRef.current) {
        return;
      }

      setRecords(dedupeRecords(pages.flat()));
      const lastPage = pages[pages.length - 1] ?? [];
      setHasMore(lastPage.length === CUTOUT_RECHARGE_PAGE_SIZE);
      pageRef.current = pages.length;
      setErrorMessage('');
    } catch {
      // 静默回焦刷新失败时保留现有列表。
    }
  }, [loadFirstPage]);

  const refresh = useCallback(async () => {
    if (refreshingRef.current) {
      return;
    }

    refreshingRef.current = true;
    setRefreshing(true);
    const requestId = ++requestIdRef.current;

    try {
      const pageRecords = await fetchCutoutRechargeRecordsPage(1, CUTOUT_RECHARGE_PAGE_SIZE);
      if (requestId !== requestIdRef.current) {
        return;
      }

      setRecords(dedupeRecords(pageRecords));
      setHasMore(pageRecords.length === CUTOUT_RECHARGE_PAGE_SIZE);
      setErrorMessage('');
      pageRef.current = 1;
      hasLoadedOnceRef.current = true;
    } catch (error) {
      showGlobalToast(getErrorMessage(error));
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!hasMore || loading || refreshing || loadingMoreRef.current) {
      return;
    }

    loadingMoreRef.current = true;
    setLoadingMore(true);
    const nextPage = pageRef.current + 1;
    const requestId = requestIdRef.current;

    try {
      const pageRecords = await fetchCutoutRechargeRecordsPage(nextPage, CUTOUT_RECHARGE_PAGE_SIZE);
      if (requestId !== requestIdRef.current) {
        return;
      }

      setRecords((prev) => dedupeRecords([...prev, ...pageRecords]));
      setHasMore(pageRecords.length === CUTOUT_RECHARGE_PAGE_SIZE);
      if (pageRecords.length > 0) {
        pageRef.current = nextPage;
      }
    } catch (error) {
      showGlobalToast(getErrorMessage(error));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, loading, refreshing]);

  useEffect(() => {
    if (!isFocused) {
      return;
    }

    if (!hasLoadedOnceRef.current) {
      void loadFirstPage();
      return;
    }

    void reloadLoadedPagesSilently();
  }, [isFocused, loadFirstPage, reloadLoadedPagesSilently]);

  return {
    records,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    errorMessage,
    reload: () => void loadFirstPage(),
    refresh,
    loadMore,
  };
}
