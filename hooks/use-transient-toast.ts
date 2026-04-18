import { useCallback, useEffect, useState } from 'react';

/**
 * 统一管理轻提示显隐。
 */
export function useTransientToast(duration = 1800) {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('');

  const showToast = useCallback((nextMessage: string) => {
    setMessage(nextMessage);
    setVisible(true);
  }, []);

  useEffect(() => {
    if (!visible) {
      return;
    }

    const timer = setTimeout(() => {
      setVisible(false);
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, message, visible]);

  return {
    toastVisible: visible,
    toastMessage: message,
    showToast,
  };
}
