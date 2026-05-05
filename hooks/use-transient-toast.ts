import { useCallback } from 'react';

import { showGlobalToast } from '@/components/ui/toast-service';

/**
 * 统一管理轻提示显隐。
 */
export function useTransientToast(duration = 1800) {
  const showToast = useCallback((nextMessage: string) => {
    showGlobalToast(nextMessage, { duration });
  }, [duration]);

  return {
    showToast,
  };
}
