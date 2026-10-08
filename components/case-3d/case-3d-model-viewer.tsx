/**
 * 单模型 3D 预览适配器。
 *
 * 负责模型缓存解析、纹理会话、加载状态、失败重试和 WebView 进程恢复；
 * Three.js 渲染细节由 assets/case-3d-viewer 管理。
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View, type ViewStyle } from 'react-native';

import { case3dTrace, debugLog } from '@/api';
import { refreshCachedModelUri, resolveCachedModelUri } from '@/features/app-cache/model-cache';
import {
  CASE_3D_DEFAULT_RENDER_QUALITY,
  CASE_3D_LOAD_WATCHDOG_MS,
  CASE_3D_MAX_RENDER_PROCESS_RECOVERIES,
  CASE_3D_MODEL_RESOLVE_TIMEOUT_MS,
  CASE_3D_PROTOCOL_VERSION,
  createCase3dTextureSession,
  type Case3dLoadState,
  type Case3dPresentationMode,
  type Case3dRenderQuality,
  type Case3dRuntimeConfig,
  type Case3dRuntimeEvent,
  type Case3dTextureSession,
} from '@/features/case-3d';
import { useDesignScale } from '@/hooks/use-design-scale';
import { withTimeoutFallback } from '@/utils/promise-timeout';

import {
  Case3dWebView,
  loadCase3dViewerBundleSource,
  preloadCase3dViewerBundle,
} from './case-3d-webview';

export type PhoneCaseModelViewerProps = {
  modelUrl: string;
  traceStartedAt?: number;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing?: boolean;
  ringTextureUri?: string;
  renderModelAsAuthored?: boolean;
  allowZRotation?: boolean;
  autoRotateOnReady?: boolean;
  cameraFitScale?: number;
  modelViewportOffsetX?: number;
  resetSignal?: number;
  backgroundColor?: string;
  presentationMode?: Case3dPresentationMode;
  renderQuality?: Case3dRenderQuality;
  modelCacheStrategy?: 'fast' | 'cache-first' | 'smart';
  usingDefaultModel?: boolean;
  onDoublePress?: () => void;
  style?: ViewStyle;
  onModelStateChange?: (state: Case3dLoadState) => void;
};

const loadedSignatures = new Set<string>();
let requestSequence = 0;

/** 每次完整资源请求使用唯一 ID，隔离旧 WebView 和异步任务的迟到结果。 */
function createRequestId() {
  requestSequence += 1;
  return `case3d_${Date.now()}_${requestSequence}`;
}

/** 建立已成功预览缓存键，用于兼容旧接口的预热状态判断。 */
function buildSignature(props: Pick<
  PhoneCaseModelViewerProps,
  | 'modelUrl'
  | 'baseTextureUri'
  | 'caseMaterialTextureUri'
  | 'backgroundTextureUri'
  | 'backgroundLayerOpacity'
  | 'foregroundTextureUri'
  | 'foregroundTextureUnderRing'
  | 'ringTextureUri'
  | 'renderModelAsAuthored'
>) {
  return [
    props.modelUrl,
    props.baseTextureUri ?? '',
    props.caseMaterialTextureUri ?? '',
    props.backgroundTextureUri ?? '',
    props.backgroundLayerOpacity ?? 1,
    props.foregroundTextureUri ?? '',
    props.foregroundTextureUnderRing ? 'under' : 'over',
    props.ringTextureUri ?? '',
    props.renderModelAsAuthored ? 'authored' : 'mapped',
  ].join('|');
}

/** 查询相同模型与纹理组合是否曾在当前进程成功显示。 */
export function hasLoadedCase3dPreview(props: Parameters<typeof buildSignature>[0]) {
  return loadedSignatures.has(buildSignature(props));
}

/** 单模型组件实现；外部导出 memo 版本，避免页面状态变化重复创建 WebView。 */
function Case3dModelViewerBase({
  modelUrl,
  traceStartedAt,
  baseTextureUri,
  caseMaterialTextureUri,
  backgroundTextureUri,
  backgroundLayerOpacity = 1,
  foregroundTextureUri,
  foregroundTextureUnderRing = false,
  ringTextureUri,
  renderModelAsAuthored = false,
  allowZRotation = false,
  autoRotateOnReady = false,
  cameraFitScale,
  modelViewportOffsetX = 0,
  resetSignal = 0,
  backgroundColor = '#FFFFFF',
  presentationMode = 'default',
  renderQuality = CASE_3D_DEFAULT_RENDER_QUALITY,
  modelCacheStrategy = 'fast',
  usingDefaultModel = false,
  onDoublePress,
  style,
  onModelStateChange,
}: PhoneCaseModelViewerProps) {
  const { scaleSize } = useDesignScale();
  const [prepared, setPrepared] = useState<{
    requestId: string;
    modelUrl: string;
    textureSession: Case3dTextureSession;
  }>();
  const [state, setState] = useState<Case3dLoadState>('loading');
  const [revision, setRevision] = useState(0);
  const [retrySignal, setRetrySignal] = useState(0);
  const recoveriesRef = useRef(0);
  const activeRequestIdRef = useRef('');
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousResetSignalRef = useRef(resetSignal);
  const onModelStateChangeRef = useRef(onModelStateChange);
  onModelStateChangeRef.current = onModelStateChange;
  const hostRef = useRef<React.ElementRef<typeof Case3dWebView>>(null);
  const signature = useMemo(
    () =>
      buildSignature({
        modelUrl,
        baseTextureUri,
        caseMaterialTextureUri,
        backgroundTextureUri,
        backgroundLayerOpacity,
        foregroundTextureUri,
        foregroundTextureUnderRing,
        ringTextureUri,
        renderModelAsAuthored,
      }),
    [
      backgroundLayerOpacity,
      backgroundTextureUri,
      baseTextureUri,
      caseMaterialTextureUri,
      foregroundTextureUri,
      foregroundTextureUnderRing,
      modelUrl,
      renderModelAsAuthored,
      ringTextureUri,
    ]
  );

  const publishState = useCallback(
    (nextState: Case3dLoadState) => {
      setState(nextState);
      onModelStateChangeRef.current?.(nextState);
    },
    []
  );

  const clearWatchdog = useCallback(() => {
    if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
    watchdogTimerRef.current = null;
  }, []);

  const armWatchdog = useCallback(
    (requestId: string) => {
      clearWatchdog();
      watchdogTimerRef.current = setTimeout(() => {
        if (activeRequestIdRef.current !== requestId) return;
        watchdogTimerRef.current = null;
        activeRequestIdRef.current = '';
        hostRef.current?.send({ type: 'case3d:command', requestId, command: 'dispose' });
        debugLog('case-3d', 'full request watchdog expired', { modelUrl }, 'error');
        publishState('failed');
      }, CASE_3D_LOAD_WATCHDOG_MS);
    },
    [clearWatchdog, modelUrl, publishState]
  );

  // 每次模型、纹理或画质变化都创建独立资源会话；旧会话在 effect cleanup 中删除。
  useEffect(() => {
    let cancelled = false;
    let ownedSession: Case3dTextureSession | undefined;
    const requestId = createRequestId();
    activeRequestIdRef.current = requestId;
    armWatchdog(requestId);
    recoveriesRef.current = 0;
    setPrepared(undefined);
    publishState('loading');

    void (async () => {
      const resolvedModelPromise = withTimeoutFallback(
        resolveCachedModelUri(modelUrl, {
          strategy: modelCacheStrategy === 'smart' ? 'cache-first' : modelCacheStrategy,
          priority: modelCacheStrategy === 'fast' ? 'normal' : 'high',
        }),
        CASE_3D_MODEL_RESOLVE_TIMEOUT_MS,
        modelUrl
      );
      const textureSession = await createCase3dTextureSession(
        requestId,
        {
          backgroundTextureUri,
          foregroundTextureUri,
          ringTextureUri,
        },
        resolvedModelPromise,
        renderQuality
      );
      const resolvedModelUrl = await resolvedModelPromise;
      return { resolvedModelUrl, textureSession };
    })()
      .then(({ resolvedModelUrl, textureSession }) => {
        ownedSession = textureSession;
        if (cancelled || activeRequestIdRef.current !== requestId) {
          void textureSession.dispose();
          return;
        }
        setPrepared({
          requestId,
          modelUrl: textureSession.modelUri || resolvedModelUrl || modelUrl,
          textureSession,
        });
        case3dTrace('case-3d', '资源准备完成', {
          requestId,
          modelUriKind: textureSession.modelUri?.startsWith('file://') ? 'file' : 'remote',
          hasBackgroundTexture: Boolean(textureSession.backgroundTextureUri),
          hasForegroundTexture: Boolean(textureSession.foregroundTextureUri),
          hasRingTexture: Boolean(textureSession.ringTextureUri),
          inferredLayerMode: textureSession.backgroundTextureUri && textureSession.foregroundTextureUri ? 'dual' : 'single',
          ...textureSession.diagnostics,
        });
      })
      .catch((error) => {
        debugLog('case-3d', 'resource preparation failed', { message: String(error) }, 'error');
        if (!cancelled) {
          clearWatchdog();
          publishState('failed');
        }
      });

    return () => {
      cancelled = true;
      if (activeRequestIdRef.current === requestId) clearWatchdog();
      if (ownedSession) void ownedSession.dispose();
    };
  }, [
    backgroundTextureUri,
    foregroundTextureUri,
    modelCacheStrategy,
    modelUrl,
    armWatchdog,
    clearWatchdog,
    publishState,
    renderQuality,
    retrySignal,
    ringTextureUri,
  ]);

  useEffect(() => {
    if (!prepared || resetSignal <= 0 || resetSignal === previousResetSignalRef.current) return;
    previousResetSignalRef.current = resetSignal;
    hostRef.current?.send({
      type: 'case3d:command',
      requestId: prepared.requestId,
      command: 'reset',
    });
  }, [prepared, resetSignal]);

  const config = useMemo<Case3dRuntimeConfig | undefined>(
    () =>
      prepared
        ? {
            protocolVersion: CASE_3D_PROTOCOL_VERSION,
            progressiveStartup: Platform.OS === 'android' && renderQuality !== 'low',
            mode: 'single',
            requestId: prepared.requestId,
            modelUrl: prepared.modelUrl,
            modelFallbackUrl: /^https?:\/\//i.test(modelUrl) && prepared.modelUrl !== modelUrl ? modelUrl : undefined,
            backgroundTextureUri: prepared.textureSession.backgroundTextureUri,
            backgroundLayerOpacity,
            foregroundTextureUri: prepared.textureSession.foregroundTextureUri,
            foregroundTextureUnderRing,
            ringTextureUri: prepared.textureSession.ringTextureUri,
            renderModelAsAuthored,
            usingDefaultModel,
            allowZRotation,
            autoRotateOnReady,
            cameraFitScale,
            modelViewportOffsetX,
            backgroundColor,
            presentationMode,
            renderQuality,
          }
        : undefined,
    [
      allowZRotation,
      autoRotateOnReady,
      backgroundColor,
      backgroundLayerOpacity,
      cameraFitScale,
      foregroundTextureUnderRing,
      modelUrl,
      modelViewportOffsetX,
      prepared,
      presentationMode,
      renderModelAsAuthored,
      renderQuality,
      usingDefaultModel,
    ]
  );

  // Runtime 报 loaded 后还要校验可打印 Mesh 是否真正接收了业务纹理。
  const handleEvent = useCallback(
    (event: Case3dRuntimeEvent) => {
      if (event.requestId !== activeRequestIdRef.current) return;
      if (event.type === 'case3d:double-press') onDoublePress?.();
      if (event.type === 'case3d:texture-debug') {
        debugLog('case-3d', 'texture debug', event.payload, 'log');
      }
      if (event.type === 'case3d:loading') {
        publishState('loading');
        armWatchdog(event.requestId);
      }
      if (event.type === 'case3d:model-loaded') {
        const missingMappedTexture =
          !renderModelAsAuthored &&
          ((Boolean(foregroundTextureUri || ringTextureUri) && !event.payload?.appliedForeground) ||
            (Boolean(backgroundTextureUri) &&
              !event.payload?.appliedBackground &&
              !event.payload?.appliedForeground));
        if (missingMappedTexture) {
          clearWatchdog();
          hostRef.current?.send({ type: 'case3d:command', requestId: event.requestId, command: 'dispose' });
          debugLog('case-3d', 'printable mesh contract failed', event.payload, 'error');
          publishState('failed');
          return;
        }
        loadedSignatures.add(signature);
        clearWatchdog();
        publishState('loaded');
      }
      if (event.type === 'case3d:error') {
        clearWatchdog();
        hostRef.current?.send({ type: 'case3d:command', requestId: event.requestId, command: 'dispose' });
        debugLog('case-3d', 'runtime error', event.payload, 'error');
        publishState('failed');
      }
    },
    [
      backgroundTextureUri,
      armWatchdog,
      clearWatchdog,
      foregroundTextureUri,
      onDoublePress,
      publishState,
      renderModelAsAuthored,
      ringTextureUri,
      signature,
    ]
  );

  /** WebView 渲染进程最多自动恢复一次，第二次失败交给现有 2D 降级层。 */
  const handleRenderProcessGone = (details: unknown) => {
    debugLog('case-3d', 'render process gone', details, 'error');
    if (recoveriesRef.current < CASE_3D_MAX_RENDER_PROCESS_RECOVERIES) {
      recoveriesRef.current += 1;
      publishState('loading');
      if (prepared) armWatchdog(prepared.requestId);
      setRevision((value) => value + 1);
    } else {
      clearWatchdog();
      publishState('failed');
    }
  };

  /** 强制刷新模型缓存并重建完整资源会话。 */
  const retry = () => {
    publishState('loading');
    setRetrySignal((value) => value + 1);
    void refreshCachedModelUri(modelUrl, 'high');
  };

  const blackBackground = presentationMode === 'black' || presentationMode === 'blackGrid';
  const viewerBackground = presentationMode === 'transparent' ? 'transparent' : blackBackground ? '#000000' : backgroundColor;
  if (!modelUrl) {
    return (
      <View style={[{ alignItems: 'center', justifyContent: 'center', backgroundColor: viewerBackground }, style]}>
        <Text style={{ color: blackBackground ? '#FFFFFF' : '#222222', fontSize: scaleSize(13) }}>暂无模型</Text>
      </View>
    );
  }

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: viewerBackground }, style]}>
      {config ? (
        <Case3dWebView
          ref={hostRef}
          config={config}
          traceStartedAt={traceStartedAt}
          revision={revision}
          backgroundColor={viewerBackground}
          style={{ flex: 1 }}
          onRuntimeEvent={handleEvent}
          onRenderProcessGone={handleRenderProcessGone}
          onRuntimeSuspended={clearWatchdog}
        />
      ) : null}
      {state !== 'loaded' ? (
        <View
          pointerEvents={state === 'failed' ? 'auto' : 'none'}
          style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: viewerBackground }}>
          {state === 'failed' ? (
            <Pressable onPress={retry} style={{ paddingHorizontal: scaleSize(16), paddingVertical: scaleSize(10) }}>
              <Text style={{ color: blackBackground ? '#FFFFFF' : '#222222', fontSize: scaleSize(13) }}>模型加载失败，点击重试</Text>
            </Pressable>
          ) : (
            <ActivityIndicator size="small" color={blackBackground ? '#FFFFFF' : '#222222'} />
          )}
        </View>
      ) : null}
    </View>
  );
}

export const Case3dModelViewer = memo(Case3dModelViewerBase);
export { loadCase3dViewerBundleSource, preloadCase3dViewerBundle };
