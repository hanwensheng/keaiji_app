/**
 * React Native 与 Three.js Runtime 之间的 WebView Host。
 *
 * 负责读取本地 Bundle、构造最小 HTML、转发 Bridge 消息、同步页面/App 生命周期，
 * 并在卸载时通知 Runtime 主动释放 WebGL 资源。模型与纹理不内联到 HTML。
 */
import { Asset } from 'expo-asset';
import * as Device from 'expo-device';
import * as FileSystem from 'expo-file-system/legacy';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Dimensions, PixelRatio, Platform, View, type ViewStyle } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api';
import { getModelCacheReadAccessUri } from '@/features/app-cache/model-cache';
import type { Case3dHostCommand, Case3dRuntimeConfig, Case3dRuntimeEvent } from '@/features/case-3d';
import { readFileText } from '@/utils/file-system';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const CASE_3D_BUNDLE_ASSET = require('@/assets/case-3d-viewer/case-3d-viewer.bundle');

let bundleSourcePromise: Promise<string> | null = null;
let hasLoggedQualityProfile = false;
const activeRuntimeDocumentUris = new Set<string>();
let orphanRuntimeDocumentCleanupPromise: Promise<void> | undefined;
const RUNTIME_DOCUMENT_PREFIX = 'case3d-host-';

/** 全局复用 Viewer Bundle 文本，避免每个预览 WebView 都重复读取打包资源。 */
export async function loadCase3dViewerBundleSource() {
  if (!bundleSourcePromise) {
    bundleSourcePromise = (async () => {
      const asset = Asset.fromModule(CASE_3D_BUNDLE_ASSET);
      await asset.downloadAsync();
      return readFileText(asset.localUri ?? asset.uri);
    })().catch((error) => {
      bundleSourcePromise = null;
      throw error;
    });
  }
  return bundleSourcePromise;
}

/** 后台预读 Bundle；失败不抛给业务页面，正式挂载时仍会再次报告错误。 */
export function preloadCase3dViewerBundle() {
  return loadCase3dViewerBundleSource().then(() => undefined).catch(() => undefined);
}

/** 防止配置中的 `<` 提前结束内联 script 标签。 */
function serialize(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function safeFileSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** 清理上一次 JS 进程异常退出后遗留的 Host 文档，不触碰模型和纹理文件。 */
function cleanupOrphanRuntimeDocuments(cacheRoot: string) {
  if (!orphanRuntimeDocumentCleanupPromise) {
    orphanRuntimeDocumentCleanupPromise = FileSystem.readDirectoryAsync(cacheRoot)
      .then(async (names) => {
        const orphanUris = names
          .filter((name) => name.startsWith(RUNTIME_DOCUMENT_PREFIX) && name.endsWith('.html'))
          .map((name) => `${cacheRoot}${name}`)
          .filter((uri) => !activeRuntimeDocumentUris.has(uri));
        await Promise.all(
          orphanUris.map((uri) =>
            FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined)
          )
        );
      })
      .catch(() => undefined);
  }
  return orphanRuntimeDocumentCleanupPromise;
}

/**
 * 原生端必须从 file:// 文档启动，iOS 才会应用 allowingReadAccessToURL。
 * loadHTMLString 的 baseUrl 只负责相对路径解析，不能授予会话纹理读取权限。
 */
async function createRuntimeDocument(cacheRoot: string, name: string, html: string) {
  const info = await FileSystem.getInfoAsync(cacheRoot);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(cacheRoot, { intermediates: true });
  }

  const uri = `${cacheRoot}${name}`;
  activeRuntimeDocumentUris.add(uri);
  void cleanupOrphanRuntimeDocuments(cacheRoot);

  try {
    await FileSystem.writeAsStringAsync(uri, html);
  } catch (error) {
    activeRuntimeDocumentUris.delete(uri);
    throw error;
  }

  let disposed = false;
  return {
    uri,
    async dispose() {
      if (disposed) return;
      disposed = true;
      activeRuntimeDocumentUris.delete(uri);
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
    },
  };
}

/** 只把 Runtime 与轻量配置写入 HTML；模型和纹理继续使用会话文件 URI。 */
function buildHtml(bundleSource: string, config: Case3dRuntimeConfig) {
  const background =
    config.presentationMode === 'transparent'
      ? 'transparent'
      : config.presentationMode === 'black' || config.presentationMode === 'blackGrid'
        ? '#000000'
        : config.backgroundColor;
  return `<!doctype html>
<html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>html,body,#root{width:100%;height:100%;margin:0;overflow:hidden;background:${background};touch-action:none}canvas{display:block;width:100%!important;height:100%!important}</style>
</head><body><div id="root"></div><script>${bundleSource}</script><script>
try { window.__case3d = window.Case3dViewerRuntime.createRuntime(${serialize(config)}); }
catch (error) { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({type:'case3d:error',requestId:${serialize(config.requestId)},payload:{code:'webgl',message:String(error)}})); }
</script></body></html>`;
}

function logQualityProfile(event: Case3dRuntimeEvent, mode: Case3dRuntimeConfig['mode']) {
  if (hasLoggedQualityProfile) return;
  const quality = event.payload;
  if (!quality) return;
  hasLoggedQualityProfile = true;
  const needsAttention = quality.belowDefaultQuality || quality.temporaryPixelRatioReduction;
  const log = needsAttention ? console.warn : console.info;
  const totalMemoryGiB = Device.totalMemory
    ? Number((Device.totalMemory / 1024 ** 3).toFixed(2))
    : undefined;
  const deviceLabel = `${Device.brand ?? 'unknown'} ${Device.modelName ?? 'unknown'}`;
  const downgradeLabel = quality.belowDefaultQuality ? '是' : '否';

  log(
    `${needsAttention ? '⚠️' : '✅'} [3D画质诊断] 设备=${deviceLabel} | DEFAULT=${quality.defaultQuality} | 实际=${quality.effectiveQuality} | 是否降级=${downgradeLabel}`,
    {
      device: {
        platform: Platform.OS,
        platformVersion: Platform.Version,
        brand: Device.brand,
        manufacturer: Device.manufacturer,
        modelName: Device.modelName,
        deviceYearClass: Device.deviceYearClass,
        totalMemoryGiB,
        window: Dimensions.get('window'),
        nativePixelRatio: PixelRatio.get(),
      },
      viewer: {
        mode,
        defaultQuality: quality.defaultQuality,
        requestedQuality: quality.requestedQuality,
        effectiveQuality: quality.effectiveQuality,
        usedDefaultQuality: quality.usedDefaultQuality,
        matchesDefaultQuality: quality.matchesDefaultQuality,
        belowDefaultQuality: quality.belowDefaultQuality,
        temporaryPixelRatioReduction: quality.temporaryPixelRatioReduction,
        configuredPixelRatio: quality.configuredPixelRatio,
        webViewDevicePixelRatio: quality.devicePixelRatio,
        targetPixelRatio: quality.targetPixelRatio,
        appliedPixelRatio: quality.appliedPixelRatio,
        cssViewport: `${quality.cssViewportWidth}x${quality.cssViewportHeight}`,
        drawingBuffer: `${quality.drawingBufferWidth}x${quality.drawingBufferHeight}`,
        interactionQualityReductionEnabled: quality.interactionQualityReductionEnabled,
        interactionPixelRatio: quality.interactionPixelRatio,
        textureMaxSidePx: quality.textureMaxSidePx,
        anisotropy: `${quality.effectiveAnisotropy}/${quality.requestedAnisotropy} (GPU max ${quality.maxAnisotropy})`,
        antialias: quality.antialias,
      },
    }
  );
}

export type Case3dWebViewHandle = {
  send: (command: Case3dHostCommand) => void;
};

type Props = {
  config: Case3dRuntimeConfig;
  revision: number;
  backgroundColor: string;
  style?: ViewStyle;
  onRuntimeEvent: (event: Case3dRuntimeEvent) => void;
  onRenderProcessGone: (details: unknown) => void;
  onRuntimeSuspended: () => void;
};

/**
 * 底层 WebView 组件。业务页面不应直接使用，应通过单模型或舞台适配器接入。
 */
export const Case3dWebView = forwardRef<Case3dWebViewHandle, Props>(function Case3dWebView(
  { config, revision, backgroundColor, style, onRuntimeEvent, onRenderProcessGone, onRuntimeSuspended },
  forwardedRef
) {
  const webViewRef = useRef<WebView>(null);
  const isFocused = useIsFocused();
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const shouldRunRuntime = isFocused && isAppActive;
  const [runtimeMounted, setRuntimeMounted] = useState(shouldRunRuntime);
  const [bundleSource, setBundleSource] = useState<string>();
  const [runtimeDocument, setRuntimeDocument] = useState<{ key: string; uri: string }>();

  useImperativeHandle(forwardedRef, () => ({
    send(command) {
      webViewRef.current?.postMessage(JSON.stringify(command));
    },
  }));

  // 页面失焦或 App 进入后台时主动销毁 WebGL；恢复后重建，避免后台 Context 累积。
  useEffect(() => {
    let cancelled = false;
    loadCase3dViewerBundleSource()
      .then((source) => {
        if (!cancelled) setBundleSource(source);
      })
      .catch((error) => {
        debugLog('case-3d', 'bundle load failed', { message: String(error) }, 'error');
        if (!cancelled) {
          setBundleSource('');
          onRuntimeEvent({
            type: 'case3d:error',
            requestId: config.requestId,
            payload: { code: 'bundle', message: String(error) },
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [config.requestId, onRuntimeEvent]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setIsAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (shouldRunRuntime) {
      setRuntimeMounted(true);
      return;
    }
    onRuntimeSuspended();
    const command: Case3dHostCommand = {
      type: 'case3d:command',
      requestId: config.requestId,
      command: 'dispose',
    };
    webViewRef.current?.postMessage(JSON.stringify(command));
    webViewRef.current?.stopLoading();
    setRuntimeMounted(false);
  }, [config.requestId, onRuntimeSuspended, shouldRunRuntime]);

  useEffect(
    () => () => {
      // 卸载时先通知 Runtime 释放 GPU 资源，再终止仍在进行的 WebView 加载。
      const command: Case3dHostCommand = {
        type: 'case3d:command',
        requestId: config.requestId,
        command: 'dispose',
      };
      webViewRef.current?.postMessage(JSON.stringify(command));
      webViewRef.current?.stopLoading();
    },
    [config.requestId]
  );

  const runtimeHtml = useMemo(
    () => (bundleSource ? buildHtml(bundleSource, config) : undefined),
    [bundleSource, config]
  );
  const runtimeDocumentKey = useMemo(
    () =>
      runtimeHtml
        ? `${config.requestId}:${revision}:${hashString(serialize(config))}:${hashString(bundleSource ?? '')}`
        : '',
    [bundleSource, config, revision, runtimeHtml]
  );
  const fileReadAccessUrl = getModelCacheReadAccessUri();

  useEffect(() => {
    if (Platform.OS === 'web' || !runtimeHtml || !runtimeDocumentKey) return;

    let cancelled = false;
    let ownedDocument: Awaited<ReturnType<typeof createRuntimeDocument>> | undefined;
    setRuntimeDocument(undefined);

    if (!fileReadAccessUrl) {
      onRuntimeEvent({
        type: 'case3d:error',
        requestId: config.requestId,
        payload: { code: 'webview', message: '3D runtime cache unavailable' },
      });
      return;
    }

    const fileName = `${RUNTIME_DOCUMENT_PREFIX}${safeFileSegment(config.requestId)}-${revision}-${hashString(runtimeDocumentKey)}.html`;
    void createRuntimeDocument(fileReadAccessUrl, fileName, runtimeHtml)
      .then((document) => {
        ownedDocument = document;
        if (cancelled) {
          void document.dispose();
          return;
        }
        setRuntimeDocument({ key: runtimeDocumentKey, uri: document.uri });
      })
      .catch((error) => {
        debugLog('case-3d', 'runtime document write failed', { message: String(error) }, 'error');
        if (!cancelled) {
          onRuntimeEvent({
            type: 'case3d:error',
            requestId: config.requestId,
            payload: { code: 'webview', message: String(error) },
          });
        }
      });

    return () => {
      cancelled = true;
      if (ownedDocument) void ownedDocument.dispose();
    };
  }, [config.requestId, fileReadAccessUrl, onRuntimeEvent, revision, runtimeDocumentKey, runtimeHtml]);

  const source =
    Platform.OS === 'web'
      ? runtimeHtml
        ? { html: runtimeHtml, baseUrl: fileReadAccessUrl }
        : undefined
      : runtimeDocument?.key === runtimeDocumentKey
        ? { uri: runtimeDocument.uri }
        : undefined;

  /** 解析并过滤 Runtime 事件；过期 requestId 不得影响当前预览状态。 */
  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as Case3dRuntimeEvent;
      if (payload.requestId === config.requestId) {
        if (payload.type === 'case3d:quality-profile') logQualityProfile(payload, config.mode);
        onRuntimeEvent(payload);
      }
    } catch {
      debugLog('case-3d', 'ignored malformed runtime event', {}, 'warn');
    }
  };

  if (!source || !runtimeMounted) {
    return (
      <View style={[{ alignItems: 'center', justifyContent: 'center', backgroundColor }, style]}>
        <ActivityIndicator size="small" color={backgroundColor === '#000000' ? '#FFFFFF' : '#222222'} />
      </View>
    );
  }

  return (
    <WebView
      key={`${config.requestId}:${revision}:${runtimeDocumentKey}`}
      ref={webViewRef}
      originWhitelist={['*']}
      source={source}
      javaScriptEnabled
      domStorageEnabled={false}
      allowFileAccess
      allowFileAccessFromFileURLs
      allowUniversalAccessFromFileURLs
      allowingReadAccessToURL={fileReadAccessUrl}
      mixedContentMode="always"
      onMessage={handleMessage}
      onLoadEnd={() => {
        const command: Case3dHostCommand = {
          type: 'case3d:command',
          requestId: config.requestId,
          command: 'resume',
        };
        webViewRef.current?.postMessage(JSON.stringify(command));
      }}
      onError={(event) =>
        onRuntimeEvent({
          type: 'case3d:error',
          requestId: config.requestId,
          payload: { code: 'webview', message: event.nativeEvent.description },
        })
      }
      onHttpError={(event) =>
        debugLog('case-3d', 'webview http error', event.nativeEvent, 'error')
      }
      onRenderProcessGone={(event) => onRenderProcessGone(event.nativeEvent)}
      onContentProcessDidTerminate={(event) => onRenderProcessGone(event.nativeEvent)}
      scrollEnabled={false}
      bounces={false}
      androidLayerType="hardware"
      containerStyle={{ backgroundColor }}
      style={[{ backgroundColor }, style]}
    />
  );
});
