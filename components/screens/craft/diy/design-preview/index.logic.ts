import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { InteractionManager } from 'react-native';

import { pickFirstParam } from '@/utils/route-params';

import { deletePreviewSession, readPreviewSession } from './index.api';
import type { DesignPreviewRouteParams, DesignPreviewState } from './index.type';

/** 管理会话读取、页面就绪及退出时序，不改变纹理生成或 3D Runtime。 */
export function useDesignPreviewLogic(): DesignPreviewState {
  const router = useRouter();
  const params = useLocalSearchParams<DesignPreviewRouteParams>();
  const sessionId = pickFirstParam(params.sessionId) ?? null;
  const [payload, setPayload] = useState<DesignPreviewState['payload']>(null);
  const [contentReady, setContentReady] = useState(false);
  const closingRef = useRef(false);
  const closeFrameRef = useRef<number | null>(null);
  const screenMountedAtRef = useRef(Date.now());

  useEffect(() => {
    const nextPayload = readPreviewSession(sessionId);

    if (!nextPayload) {
      router.back();
      return;
    }

    setPayload(nextPayload);
  }, [router, sessionId]);

  useEffect(() => {
    if (!payload) {
      setContentReady(false);
      return;
    }

    const task = InteractionManager.runAfterInteractions(() => {
      setContentReady(true);
    });

    return () => {
      task.cancel();
    };
  }, [payload]);

  useEffect(() => {
    return () => {
      if (closeFrameRef.current !== null) {
        cancelAnimationFrame(closeFrameRef.current);
      }
    };
  }, []);

  const title = payload?.title?.trim() || '预览';
  const isViewMode = title === '查看';
  const summaryText = useMemo(() => {
    if (isViewMode) {
      return payload?.effectLabel?.trim() || '当前预览';
    }

    return [payload?.modelName, payload?.effectLabel, payload?.materialLabel]
      .map((item) => item?.trim())
      .filter(Boolean)
      .join('   ');
  }, [isViewMode, payload?.effectLabel, payload?.materialLabel, payload?.modelName]);

  /** 先卸载原生 WebView，再经过两帧返回，保留旧版防重与资源释放时序。 */
  const handleBack = () => {
    if (closingRef.current) {
      return;
    }

    closingRef.current = true;
    setContentReady(false);
    deletePreviewSession(sessionId);

    closeFrameRef.current = requestAnimationFrame(() => {
      closeFrameRef.current = requestAnimationFrame(() => {
        closeFrameRef.current = null;
        if (router.canGoBack()) {
          router.back();
        }
      });
    });
  };

  return {
    payload, contentReady, title, isViewMode, summaryText,
    screenMountedAt: screenMountedAtRef.current,
    handleBack,
  };
}
