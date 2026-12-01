import { usePreventRemove } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';

import { getAccessToken } from '@/api';
import { showGlobalToast } from '@/components/ui/toast-service';
import {
  getCutoutCount,
  markCutoutPurchaseReturned,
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
  const currentReturnTo = useCurrentRouteReturnTo();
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

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setStatus('loading');
    setErrorMessage(undefined);

    try {
      const nextContent = await fetchCutoutPurchaseContent();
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

  const navigateBackAfterPayment = useCallback(() => {
    leavingAfterPaymentRef.current = true;
    markCutoutPurchaseReturned();
    showGlobalToast('购买成功');
    setPaying(false);
    requestAnimationFrame(() => {
      router.back();
    });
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
          returnTo: currentReturnTo || '/cutout-purchase',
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
      navigateBackAfterPayment();
      return;
    } catch (error) {
      if (isWechatPayPendingConfirmationError(error)) {
        const synced = await waitForCutoutCreditSync(beforeCount, 6, 1000);
        if (synced) {
          navigateBackAfterPayment();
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

  return {
    router,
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
    purchase,
  };
}
