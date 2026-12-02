import { usePreventRemove } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { getAccessToken } from '@/api';
import { showGlobalToast } from '@/components/ui/toast-service';
import {
  getCutoutCount,
  getHasCutoutRecharged,
  isCutoutSessionSynced,
  markCutoutPurchaseReturned,
  subscribeCutoutCount,
  syncCutoutCount,
} from '@/features/diy/cutout-session';
import { isWechatPayPendingConfirmationError } from '@/features/wechat/client';
import { useCurrentRouteReturnTo } from '@/hooks/use-current-route-return-to';
import {
  fetchCutoutPurchaseContent,
  purchaseCutoutPackage,
  type CutoutPurchaseContent,
} from './index.api';

type LoadStatus = 'loading' | 'ready' | 'error';

const INITIAL_CONTENT: CutoutPurchaseContent = {
  packages: [],
  notices: [],
  noticeItems: [],
};

async function waitForCutoutCreditSync(beforeCount: number, maxAttempts: number, delayMs: number) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const nextCount = await syncCutoutCount({ force: true });
    if (nextCount > beforeCount) {
      return true;
    }
    if (attempt < maxAttempts - 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return getCutoutCount() > beforeCount;
}

export function useCutoutPurchaseLogic() {
  const router = useRouter();
  const params = useLocalSearchParams<{ source?: string | string[] }>();
  const source = Array.isArray(params.source) ? params.source[0] : params.source;
  const isMineEntry = source === 'mine';
  const currentReturnTo = useCurrentRouteReturnTo();
  const remainingCutoutCount = useSyncExternalStore(
    subscribeCutoutCount,
    getCutoutCount,
    getCutoutCount
  );
  const hasRecharged = useSyncExternalStore(
    subscribeCutoutCount,
    getHasCutoutRecharged,
    getHasCutoutRecharged
  );
  const isCutoutSynced = useSyncExternalStore(
    subscribeCutoutCount,
    isCutoutSessionSynced,
    isCutoutSessionSynced
  );
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string>();
  const [content, setContent] = useState<CutoutPurchaseContent>(INITIAL_CONTENT);
  const [selectedId, setSelectedId] = useState('');
  const [noticesVisible, setNoticesVisible] = useState(false);
  const [paying, setPaying] = useState(false);
  const payingRef = useRef(false);
  const leavingAfterPaymentRef = useRef(false);
  const requestIdRef = useRef(0);

  usePreventRemove(paying, () => undefined);

  useFocusEffect(
    useCallback(() => {
      if (getAccessToken()) {
        void syncCutoutCount({ force: true });
      }
    }, [])
  );

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setStatus('loading');
    setErrorMessage(undefined);

    try {
      const [nextContent] = await Promise.all([
        fetchCutoutPurchaseContent(),
        getAccessToken() ? syncCutoutCount({ force: true }) : Promise.resolve(0),
      ]);
      if (requestId !== requestIdRef.current) {
        return;
      }

      setContent(nextContent);
      setSelectedId((prev) =>
        nextContent.packages.some((item) => item.id === prev)
          ? prev
          : (nextContent.packages[0]?.id ?? '')
      );
      setStatus('ready');
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return;
      }
      setErrorMessage(
        error instanceof Error && error.message.trim()
          ? error.message
          : '获取抠图权益失败，请稍后重试。'
      );
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      requestIdRef.current += 1;
    };
  }, [load]);

  const selected =
    content.packages.find((item) => item.id === selectedId) ?? content.packages[0];

  const handlePaymentSuccess = useCallback(() => {
    if (isMineEntry) {
      showGlobalToast('购买成功');
      return;
    }

    leavingAfterPaymentRef.current = true;
    markCutoutPurchaseReturned();
    showGlobalToast('购买成功');
    setPaying(false);
    requestAnimationFrame(() => {
      router.back();
    });
  }, [isMineEntry, router]);

  const handleOpenRechargeRecords = useCallback(() => {
    if (payingRef.current || leavingAfterPaymentRef.current) {
      return;
    }
    router.push('/cutout-recharge-records' as Href);
  }, [router]);

  const handleBack = useCallback(() => {
    if (payingRef.current || leavingAfterPaymentRef.current) {
      return;
    }
    router.back();
  }, [router]);

  const purchase = async () => {
    if (!selected || payingRef.current || leavingAfterPaymentRef.current) {
      return;
    }

    if (!getAccessToken()) {
      router.push({
        pathname: '/mine-login',
        params: {
          returnTo: currentReturnTo || (isMineEntry ? '/cutout-purchase?source=mine' : '/cutout-purchase'),
        },
      });
      return;
    }

    const beforeCount = getCutoutCount();

    try {
      payingRef.current = true;
      setPaying(true);

      await purchaseCutoutPackage(selected.id);
      await waitForCutoutCreditSync(beforeCount, 5, 800);
      handlePaymentSuccess();
      return;
    } catch (error) {
      if (isWechatPayPendingConfirmationError(error)) {
        const synced = await waitForCutoutCreditSync(beforeCount, 6, 1000);
        if (synced) {
          handlePaymentSuccess();
          return;
        }
        showGlobalToast('未收到微信支付结果，请稍后确认剩余次数');
        return;
      }

      showGlobalToast(
        error instanceof Error && error.message.trim()
          ? error.message
          : '支付失败，请稍后重试'
      );
    } finally {
      if (!leavingAfterPaymentRef.current) {
        payingRef.current = false;
        setPaying(false);
      }
    }
  };

  const hasAccessToken = Boolean(getAccessToken());
  const headerReady = !hasAccessToken || isCutoutSynced || status !== 'loading';
  const showRemainingCard = hasRecharged;

  return {
    router,
    isMineEntry,
    showRemainingCard,
    headerReady,
    remainingCutoutCount,
    status,
    errorMessage,
    reload: load,
    content,
    selected,
    selectedId: selected?.id ?? '',
    setSelectedId,
    noticesVisible,
    setNoticesVisible,
    paying,
    handleBack,
    handleOpenRechargeRecords,
    purchase,
  };
}
