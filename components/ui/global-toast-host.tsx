import { useEffect, useRef, useState } from 'react';

import { AppToast } from './app-toast';
import { subscribeGlobalToast } from './toast-service';

const DEFAULT_TOAST_DURATION = 1800;

/**
 * 根级 Toast 容器。
 * 页面和接口层都通过 toast-service 投递消息，这里统一渲染黑底样式。
 */
export function GlobalToastHost() {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return subscribeGlobalToast((payload) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      setMessage(payload.message);
      setVisible(true);
      timerRef.current = setTimeout(() => {
        setVisible(false);
      }, payload.duration ?? DEFAULT_TOAST_DURATION);
    });
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    },
    []
  );

  return <AppToast visible={visible} message={message} />;
}
