/**
 * 多模型效果舞台适配器。
 *
 * 负责活动索引、邻近模型预取、单项加载状态和失败重试；Runtime 只保留
 * preloadRadius 范围内的模型，降低效果选择页同时驻留多个 GLB 的内存压力。
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, Text, View, type ViewStyle } from 'react-native';

import { debugLog } from '@/api';
import { refreshCachedModelUri, resolveCachedModelUri } from '@/features/app-cache/model-cache';
import {
  CASE_3D_DEFAULT_RENDER_QUALITY,
  CASE_3D_LOAD_WATCHDOG_MS,
  CASE_3D_MAX_RENDER_PROCESS_RECOVERIES,
  CASE_3D_PROTOCOL_VERSION,
  type Case3dLoadState,
  type Case3dPresentationMode,
  type Case3dRenderQuality,
  type Case3dRuntimeConfig,
  type Case3dRuntimeEvent,
  type Case3dStageModel,
} from '@/features/case-3d';

import { Case3dWebView, type Case3dWebViewHandle } from './case-3d-webview';

export type PhoneCaseEffectStageModel = Case3dStageModel;

export type PhoneCaseEffectStageViewerProps = {
  models: PhoneCaseEffectStageModel[];
  activeIndex: number;
  cameraFitScale?: number;
  renderQuality?: Case3dRenderQuality;
  presentationMode?: Case3dPresentationMode;
  preloadRadius?: number;
  showNeighborModels?: boolean;
  onModelStateChange?: (index: number, state: Case3dLoadState) => void;
  onDoublePressCenter?: () => void;
  style?: ViewStyle;
};

let stageRequestSequence = 0;

/** 为每次舞台实例生成唯一请求 ID，阻止旧实例消息污染当前状态。 */
function nextRequestId() {
  stageRequestSequence += 1;
  return `case3d_stage_${Date.now()}_${stageRequestSequence}`;
}

/** 舞台组件实现；外部导出 memo 版本以减少父页面切换状态造成的重渲染。 */
function Case3dEffectStageViewerBase({
  models,
  activeIndex,
  cameraFitScale,
  renderQuality = CASE_3D_DEFAULT_RENDER_QUALITY,
  presentationMode = 'blackGrid',
  preloadRadius = 1,
  showNeighborModels = false,
  onModelStateChange,
  onDoublePressCenter,
  style,
}: PhoneCaseEffectStageViewerProps) {
  const hostRef = useRef<Case3dWebViewHandle>(null);
  const recoveriesRef = useRef(0);
  const activeRequestIdRef = useRef('');
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timedOutLoadsRef = useRef(new Set<string>());
  const onModelStateChangeRef = useRef(onModelStateChange);
  onModelStateChangeRef.current = onModelStateChange;
  const [requestId, setRequestId] = useState(nextRequestId);
  const [resolvedModels, setResolvedModels] = useState<PhoneCaseEffectStageModel[]>();
  const [states, setStates] = useState<Record<number, Case3dLoadState>>({});
  const [revision, setRevision] = useState(0);
  const [retrySignal, setRetrySignal] = useState(0);
  const initialActiveIndexRef = useRef(activeIndex);
  const latestActiveIndexRef = useRef(activeIndex);
  const modelsRef = useRef(models);
  modelsRef.current = models;
  const modelsSignature = models
    .map((model) => `${model.key}:${model.modelUrl}:${model.modelFallbackUrl ?? ''}:${model.fallbackImageUri ?? ''}`)
    .join('|');
  const boundedActiveIndex = Math.max(0, Math.min(activeIndex, Math.max(models.length - 1, 0)));
  latestActiveIndexRef.current = boundedActiveIndex;
  const activeState = states[boundedActiveIndex] ?? 'loading';

  /** 同步内部索引状态与旧业务接口回调。 */
  const publishState = useCallback(
    (index: number, state: Case3dLoadState) => {
      setStates((current) => ({ ...current, [index]: state }));
      onModelStateChangeRef.current?.(index, state);
    },
    []
  );

  const clearWatchdog = useCallback(() => {
    if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
    watchdogTimerRef.current = null;
  }, []);

  const armWatchdog = useCallback(
    (nextRequestId: string, index: number) => {
      clearWatchdog();
      const loadKey = `${nextRequestId}:${index}`;
      timedOutLoadsRef.current.delete(loadKey);
      watchdogTimerRef.current = setTimeout(() => {
        if (activeRequestIdRef.current !== nextRequestId || latestActiveIndexRef.current !== index) return;
        watchdogTimerRef.current = null;
        timedOutLoadsRef.current.add(loadKey);
        hostRef.current?.send({ type: 'case3d:command', requestId: nextRequestId, command: 'dispose' });
        debugLog('case-3d-stage', 'full request watchdog expired', { index }, 'error');
        publishState(index, 'failed');
      }, CASE_3D_LOAD_WATCHDOG_MS);
    },
    [clearWatchdog, publishState]
  );

  // 模型列表变化时重新解析缓存 URI；当前项优先，其余项只做低优先级邻近预取。
  useEffect(() => {
    let cancelled = false;
    const currentModels = modelsRef.current;
    const nextRequestId = `case3d_stage_${Date.now()}_${++stageRequestSequence}`;
    activeRequestIdRef.current = nextRequestId;
    timedOutLoadsRef.current.clear();
    setRequestId(nextRequestId);
    setResolvedModels(undefined);
    setStates({});
    recoveriesRef.current = 0;
    initialActiveIndexRef.current = Math.max(
      0,
      Math.min(latestActiveIndexRef.current, Math.max(currentModels.length - 1, 0))
    );
    armWatchdog(nextRequestId, initialActiveIndexRef.current);
    const initialLoadKey = `${nextRequestId}:${initialActiveIndexRef.current}`;

    void Promise.all(
      currentModels.map(async (model, index) => {
        const priority = index === initialActiveIndexRef.current ? 'high' : 'normal';
        const modelUrl = await resolveCachedModelUri(model.modelUrl, {
          strategy: index === initialActiveIndexRef.current ? 'cache-first' : 'fast',
          priority,
        });
        return { ...model, modelUrl: modelUrl || model.modelUrl, modelFallbackUrl: model.modelUrl };
      })
      )
      .then((nextModels) => {
        if (
          !cancelled &&
          activeRequestIdRef.current === nextRequestId &&
          !timedOutLoadsRef.current.has(initialLoadKey)
        ) {
          setResolvedModels(nextModels);
        }
      })
      .catch((error) => {
        debugLog('case-3d-stage', 'model preparation failed', { message: String(error) }, 'error');
        if (!cancelled && activeRequestIdRef.current === nextRequestId) {
          clearWatchdog();
          publishState(initialActiveIndexRef.current, 'failed');
        }
      });

    return () => {
      cancelled = true;
      if (activeRequestIdRef.current === nextRequestId) clearWatchdog();
    };
  }, [armWatchdog, clearWatchdog, modelsSignature, publishState, retrySignal]);

  useEffect(() => {
    if (activeRequestIdRef.current !== requestId) return;
    publishState(boundedActiveIndex, 'loading');
    armWatchdog(requestId, boundedActiveIndex);
    if (resolvedModels) {
      hostRef.current?.send({
        type: 'case3d:set-active',
        requestId,
        activeIndex: boundedActiveIndex,
      });
    }
  }, [armWatchdog, boundedActiveIndex, publishState, requestId, resolvedModels]);

  const config = useMemo<Case3dRuntimeConfig | undefined>(
    () =>
      resolvedModels
        ? {
            protocolVersion: CASE_3D_PROTOCOL_VERSION,
            progressiveStartup: Platform.OS === 'android' && renderQuality !== 'low',
            mode: 'stage',
            requestId,
            models: resolvedModels,
            activeIndex: initialActiveIndexRef.current,
            preloadRadius: Math.max(0, preloadRadius),
            showNeighborModels,
            allowZRotation: false,
            autoRotateOnReady: false,
            cameraFitScale,
            modelViewportOffsetX: 0,
            backgroundColor: '#000000',
            presentationMode,
            renderQuality,
          }
        : undefined,
    [cameraFitScale, preloadRadius, presentationMode, renderQuality, requestId, resolvedModels, showNeighborModels]
  );

  const handleEvent = useCallback(
    (event: Case3dRuntimeEvent) => {
      if (event.requestId !== activeRequestIdRef.current) return;
      const index = event.payload?.activeIndex ?? boundedActiveIndex;
      const loadKey = `${event.requestId}:${index}`;
      if (event.type === 'case3d:double-press') onDoublePressCenter?.();
      if (event.type === 'case3d:stage-model-loading') {
        publishState(index, 'loading');
        if (index === latestActiveIndexRef.current) armWatchdog(event.requestId, index);
      }
      if (event.type === 'case3d:stage-model-loaded' && !timedOutLoadsRef.current.has(loadKey)) {
        if (index === latestActiveIndexRef.current) clearWatchdog();
        publishState(index, 'loaded');
      }
      if (event.type === 'case3d:stage-model-error' || event.type === 'case3d:error') {
        if (index === latestActiveIndexRef.current) clearWatchdog();
        if (event.type === 'case3d:error' || index === latestActiveIndexRef.current) {
          hostRef.current?.send({ type: 'case3d:command', requestId: event.requestId, command: 'dispose' });
        }
        debugLog('case-3d-stage', 'runtime error', event.payload, 'error');
        publishState(index, 'failed');
      }
    },
    [armWatchdog, boundedActiveIndex, clearWatchdog, onDoublePressCenter, publishState]
  );

  /** WebView 渲染进程最多自动恢复一次，避免低内存设备陷入无限重建。 */
  const handleRenderProcessGone = (details: unknown) => {
    debugLog('case-3d-stage', 'render process gone', details, 'error');
    if (recoveriesRef.current < CASE_3D_MAX_RENDER_PROCESS_RECOVERIES) {
      recoveriesRef.current += 1;
      publishState(boundedActiveIndex, 'loading');
      armWatchdog(requestId, boundedActiveIndex);
      setRevision((value) => value + 1);
    } else {
      clearWatchdog();
      publishState(boundedActiveIndex, 'failed');
    }
  };

  /** 只刷新当前失败模型，再重建舞台请求。 */
  const retry = () => {
    const sourceModel = models[boundedActiveIndex];
    if (!sourceModel) return;
    publishState(boundedActiveIndex, 'loading');
    setRetrySignal((value) => value + 1);
    void refreshCachedModelUri(sourceModel.modelUrl, 'high');
  };

  const fallbackImageUri = models[boundedActiveIndex]?.fallbackImageUri;
  if (!models.length) {
    return <View style={[{ backgroundColor: '#000000' }, style]} />;
  }

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#000000' }, style]}>
      {config ? (
        <Case3dWebView
          ref={hostRef}
          config={config}
          revision={revision}
          backgroundColor="#000000"
          style={{ flex: 1 }}
          onRuntimeEvent={handleEvent}
          onRenderProcessGone={handleRenderProcessGone}
          onRuntimeSuspended={clearWatchdog}
        />
      ) : null}
      {activeState !== 'loaded' ? (
        <View
          pointerEvents={activeState === 'failed' ? 'auto' : 'none'}
          style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000' }}>
          {activeState === 'failed' ? (
            <>
              {fallbackImageUri ? (
                <Image source={{ uri: fallbackImageUri }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
              ) : null}
              <Pressable
                onPress={retry}
                style={{ position: 'absolute', right: 14, top: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 12 }}>重试</Text>
              </Pressable>
              <Text style={{ position: 'absolute', bottom: 14, color: 'rgba(255,255,255,0.72)', fontSize: 11 }}>
                模型加载失败，已切换平面预览
              </Text>
            </>
          ) : (
            <ActivityIndicator size="small" color="#FFFFFF" />
          )}
        </View>
      ) : null}
    </View>
  );
}

export const Case3dEffectStageViewer = memo(Case3dEffectStageViewerBase);
