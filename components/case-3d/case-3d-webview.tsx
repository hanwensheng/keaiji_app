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

import { case3dTrace, debugLog } from '@/api';
import { getAppCacheRootUri } from '@/features/app-cache/model-cache';
import type { Case3dHostCommand, Case3dRuntimeConfig, Case3dRuntimeEvent } from '@/features/case-3d';
import { readFileText } from '@/utils/file-system';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const CASE_3D_BUNDLE_ASSET = require('@/assets/case-3d-viewer/case-3d-viewer.bundle');

let bundleSourcePromise: Promise<string> | null = null;
let bundleScriptFilePromise: Promise<{ uri: string; name: string }> | null = null;
let hasLoggedQualityProfile = false;
const activeRuntimeDocumentUris = new Set<string>();
/** 上次孤儿清理时间戳；用于把「每进程只跑一次」改为有节流的有界重复执行。 */
let lastOrphanCleanupAt = 0;

/**
 * 运行时宿主目录，与模型缓存分目录存放。
 *
 * 模型缓存按最后修改时间裁剪时会删除目录内的旧文件；若入口文档与纹理会话目录混在其中，
 * 可能把正在使用的入口删掉导致白屏，因此两者必须分离（M5）。
 */
const RUNTIME_HOST_DIR = 'case3d-runtime/';
const RUNTIME_DOCUMENT_PREFIX = 'case3d-host-';
const RUNTIME_BUNDLE_PREFIX = 'case3d-bundle-';
/** 孤儿清理的最小间隔，单位毫秒；覆盖入口文档与纹理会话目录。 */
const ORPHAN_CLEANUP_INTERVAL_MS = 60_000;
/** 文件入口 3 秒内未收到 Runtime 的 loading 事件时，本次挂载回退到内联 HTML。 */
const RUNTIME_FILE_FALLBACK_MS = 3_000;

/** 3D 运行时宿主目录（入口文档 + Bundle 脚本文件），与模型缓存分目录。 */
function getCase3dRuntimeHostUri() {
  const root = getAppCacheRootUri();

  return root ? `${root}${RUNTIME_HOST_DIR}` : '';
}

/**
 * 单次预览的分段耗时记录。
 *
 * 只记录时间戳，不涉及 Bridge 协议：全部由 Host 侧已存在的事件推导，
 * 因此新增追踪不会改变 Runtime 行为，也不向上游暴露新字段。
 */
type Case3dRuntimeTiming = {
  viewerMountedAt?: number;
  bundleRequestAt?: number;
  bundleReadyAt?: number;
  documentReadyAt?: number;
  loadingAt?: number;
  targetReadyAt?: number;
  modelLoadedAt?: number;
  reportedRuntimeStart?: boolean;
  reportedSegment?: boolean;
};

/** 求两段时间戳差值（毫秒）；缺任一端时返回 undefined，便于日志里直接看出「没走到这一步」。 */
function phaseDeltaMs(from?: number, to?: number) {
  if (!from || !to) return undefined;
  return Math.max(0, Math.round(to - from));
}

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

/**
 * 清理上一次 JS 进程异常退出后遗留的宿主文档与 Bundle 脚本，不触碰当前仍在使用的文件。
 *
 * 原实现是模块级一次性 Promise，冷启动之后新产生的入口文档与 Bundle 脚本在本进程内不再回收。
 * 现在改为有节流的有界重复执行：首次立即执行，之后同一 JS 进程内最快每 60s 一次。
 */
function cleanupOrphanRuntimeDocuments(hostRoot: string) {
  const now = Date.now();
  if (now - lastOrphanCleanupAt < ORPHAN_CLEANUP_INTERVAL_MS) return Promise.resolve();
  lastOrphanCleanupAt = now;

  return FileSystem.readDirectoryAsync(hostRoot)
    .then(async (names) => {
      const orphanUris = names
        .filter(
          (name) =>
            (name.startsWith(RUNTIME_DOCUMENT_PREFIX) || name.startsWith(RUNTIME_BUNDLE_PREFIX)) &&
            !activeRuntimeDocumentUris.has(`${hostRoot}${name}`)
        )
        .map((name) => `${hostRoot}${name}`);
      await Promise.all(
        orphanUris.map((uri) =>
          FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined)
        )
      );
    })
    .catch(() => undefined);
}

/**
 * 把 710KB 级 Bundle 写成独立脚本文件，按内容哈希命名，因此同一版本每个 JS 进程只写一次。
 *
 * 收益（S2）：入口文档只剩几百字节的配置，每次预览不再重复拼接与写入整份 Bundle。
 */
async function ensureBundleScriptFile(hostRoot: string, bundleSource: string) {
  if (!bundleScriptFilePromise) {
    bundleScriptFilePromise = (async () => {
      const name = `${RUNTIME_BUNDLE_PREFIX}${hashString(bundleSource)}.js`;
      const uri = `${hostRoot}${name}`;
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) {
        await FileSystem.writeAsStringAsync(uri, bundleSource);
      }
      return { uri, name };
    })().catch((error) => {
      bundleScriptFilePromise = null;
      throw error;
    });
  }

  const script = await bundleScriptFilePromise;
  // 文件名即内容哈希，命中缓存时也必须登记为在用，避免被孤儿清理删除。
  activeRuntimeDocumentUris.add(script.uri);
  return script;
}

/**
 * 原生端必须从 file:// 文档启动，iOS 才会应用 allowingReadAccessToURL。
 * loadHTMLString 的 baseUrl 只负责相对路径解析，不能授予会话纹理读取权限。
 */
async function createRuntimeDocument(hostRoot: string, name: string, html: string) {
  const info = await FileSystem.getInfoAsync(hostRoot);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(hostRoot, { intermediates: true });
  }

  const uri = `${hostRoot}${name}`;
  activeRuntimeDocumentUris.add(uri);
  void cleanupOrphanRuntimeDocuments(hostRoot);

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

/**
 * 文件入口：只写轻量配置 + 引入 Bundle 脚本文件；模型和纹理继续使用会话文件 URI。
 *
 * 两个 script 按序执行，Bundle 先定义 Case3dViewerRuntime，再由 bootstrap 读取
 * window.__case3dConfig 创建 Runtime（S2）。
 */
/** 按显示模式解析文档的背景色；与内联入口保持完全一致，避免脚本执行前露出白底。 */
function resolveDocumentBackground(config: Case3dRuntimeConfig) {
  if (config.presentationMode === 'transparent') return 'transparent';
  if (config.presentationMode === 'black' || config.presentationMode === 'blackGrid') return '#000000';

  return config.backgroundColor;
}

function buildRuntimeEntryDocument(config: Case3dRuntimeConfig, bundleScriptName: string) {
  const background = resolveDocumentBackground(config);
  return `<!doctype html>
<html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>html,body,#root{width:100%;height:100%;margin:0;overflow:hidden;background:${background};touch-action:none}canvas{display:block;width:100%!important;height:100%!important}</style>
</head><body><div id="root"></div><script>window.__case3dConfig = ${serialize(config)};</script><script src="./${bundleScriptName}"></script><script>
try { window.__case3d = window.Case3dViewerRuntime.bootstrap(); }
catch (error) { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({type:'case3d:error',requestId:${serialize(config.requestId)},payload:{code:'webgl',message:String(error)}})); }
</script></body></html>`;
}

/** 内联回退入口：Bundle 无法以脚本文件加载时使用，行为与改造前完全一致。 */
function buildHtml(bundleSource: string, config: Case3dRuntimeConfig) {
  const background = resolveDocumentBackground(config);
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
  traceStartedAt?: number;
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
  { config, revision, traceStartedAt, backgroundColor, style, onRuntimeEvent, onRenderProcessGone, onRuntimeSuspended },
  forwardedRef
) {
  const webViewRef = useRef<WebView>(null);
  const isFocused = useIsFocused();
  const timingRef = useRef<Case3dRuntimeTiming>({ viewerMountedAt: Date.now() });
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const shouldRunRuntime = isFocused && isAppActive;
  const [runtimeMounted, setRuntimeMounted] = useState(shouldRunRuntime);
  const [bundleSource, setBundleSource] = useState<string>();
  /** Bundle 脚本文件是否可用；不可用时退回内联 HTML（行为与改造前一致）。 */
  const [bundleScriptName, setBundleScriptName] = useState<string>();
  /** 文件入口是否加载失败；失败后本次挂载改用内联 HTML。 */
  const [runtimeFileUnavailable, setRuntimeFileUnavailable] = useState(false);
  const [runtimeDocument, setRuntimeDocument] = useState<{ key: string; uri: string }>();
  const sawRuntimeLoadingRef = useRef(false);

  useImperativeHandle(forwardedRef, () => ({
    send(command) {
      webViewRef.current?.postMessage(JSON.stringify(command));
    },
  }));

  // 页面失焦或 App 进入后台时主动销毁 WebGL；恢复后重建，避免后台 Context 累积。
  useEffect(() => {
    let cancelled = false;
    sawRuntimeLoadingRef.current = false;
    setRuntimeFileUnavailable(false);
    timingRef.current.bundleRequestAt = Date.now();
    loadCase3dViewerBundleSource()
      .then(async (source) => {
        if (cancelled) return;
        timingRef.current.bundleReadyAt = Date.now();
        // 宿主目录与 Bundle 脚本文件只在首次挂载时准备；Bundle 文本全局复用。
        // 必须先尝试脚本文件、再设置 bundleSource：两者在同一批状态更新中落地，
        // 否则会先渲染一版内联文档（整份 710KB 写入），随后立刻被文件入口文档替换，
        // 等于把本批要消掉的写入开销又做了一次（S2）。
        const hostRoot = getCase3dRuntimeHostUri();
        let scriptName: string | undefined;
        if (Platform.OS !== 'web' && hostRoot) {
          try {
            const script = await ensureBundleScriptFile(hostRoot, source);
            scriptName = script.name;
          } catch (error) {
            debugLog('case-3d', '运行时脚本文件写入失败', { message: String(error) }, 'warn');
          }
        }
        if (cancelled) return;
        if (scriptName) setBundleScriptName(scriptName);
        setBundleSource(source);
      })
      .catch((error) => {
        debugLog('case-3d', '运行时Bundle读取失败', { message: String(error) }, 'error');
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

  /** 是否使用「脚本文件 + 轻量入口文档」；Web 端与脚本文件不可用时退回内联 HTML。 */
  const prefersFileHost = Platform.OS !== 'web' && Boolean(bundleScriptName) && !runtimeFileUnavailable;
  const runtimeHtml = useMemo(
    () =>
      bundleSource
        ? prefersFileHost && bundleScriptName
          ? buildRuntimeEntryDocument(config, bundleScriptName)
          : buildHtml(bundleSource, config)
        : undefined,
    [bundleScriptName, bundleSource, config, prefersFileHost]
  );
  /**
   * 文档键与 WebView key 的来源：请求 ID、重建计数、轻量配置签名与 Bundle 版本。
   *
   * 失效语义与改造前一致（配置或 Bundle 变化都会换文档与 WebView），但 Bundle 版本在文件入口下
   * 直接复用脚本文件名（本身就是内容哈希），因此不再对整份 710KB 文本做全量 FNV 哈希（S2）。
   */
  const bundleVersionKey = prefersFileHost
    ? bundleScriptName ?? ''
    : hashString(bundleSource ?? '');
  const runtimeDocumentKey = useMemo(
    () =>
      runtimeHtml
        ? `${config.requestId}:${revision}:${hashString(serialize(config))}:${bundleVersionKey}`
        : '',
    [bundleVersionKey, config, revision, runtimeHtml]
  );
  /** 入口文档与 Bundle 脚本文件的写入目录。 */
  const runtimeHostUri = getCase3dRuntimeHostUri();
  /**
   * WebView 的文件读取授权根。
   *
   * 必须是 `app-cache/` 这一层，而不是宿主子目录：纹理与模型缓存在
   * `app-cache/model-assets/...` 下，iOS 只按前缀判定授权范围，给宿主子目录会
   * 直接导致纹理 `status 0` 读取失败。写入目标（宿主子目录）与授权范围必须分开。
   */
  const fileReadAccessUrl = getAppCacheRootUri();

  // 文件入口若在限定时间内没有收到 Runtime 的首个事件，本次挂载退回内联 HTML。
  useEffect(() => {
    if (!prefersFileHost || !runtimeDocument) return;
    if (sawRuntimeLoadingRef.current) return;
    const timer = setTimeout(() => {
      if (sawRuntimeLoadingRef.current) return;
      debugLog('case-3d', '文件入口未启动运行时，回退内联文档', { requestId: config.requestId }, 'warn');
      setRuntimeFileUnavailable(true);
    }, RUNTIME_FILE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [config.requestId, prefersFileHost, runtimeDocument]);

  useEffect(() => {
    if (Platform.OS === 'web' || !runtimeHtml || !runtimeDocumentKey) return;

    let cancelled = false;
    let ownedDocument: Awaited<ReturnType<typeof createRuntimeDocument>> | undefined;
    // 每次换文档（requestId / revision 变化）都重新计时；Bundle 文本是全局复用的，时间戳保留。
    timingRef.current = {
      viewerMountedAt: timingRef.current.viewerMountedAt,
      bundleRequestAt: timingRef.current.bundleRequestAt,
      bundleReadyAt: timingRef.current.bundleReadyAt,
    };
    setRuntimeDocument(undefined);

    if (!runtimeHostUri) {
      onRuntimeEvent({
        type: 'case3d:error',
        requestId: config.requestId,
        payload: { code: 'webview', message: '3D runtime cache unavailable' },
      });
      return;
    }

    const fileName = `${RUNTIME_DOCUMENT_PREFIX}${safeFileSegment(config.requestId)}-${revision}-${hashString(runtimeDocumentKey).slice(0, 8)}.html`;
    void createRuntimeDocument(runtimeHostUri, fileName, runtimeHtml)
      .then((document) => {
        ownedDocument = document;
        if (cancelled) {
          void document.dispose();
          return;
        }
        timingRef.current.documentReadyAt = Date.now();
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
  }, [config.requestId, onRuntimeEvent, revision, runtimeDocumentKey, runtimeHtml, runtimeHostUri]);

  const source =
    Platform.OS === 'web'
      ? runtimeHtml
        ? { html: runtimeHtml, baseUrl: fileReadAccessUrl }
        : undefined
      : runtimeDocument?.key === runtimeDocumentKey
        ? { uri: runtimeDocument.uri }
        : undefined;

  /**
   * 记录 Runtime 上报的关键时间点，并在 model-loaded 时输出一次分段耗时。
   *
   * 只读取已有事件的类型，不新增 Bridge 字段：任何 Runtime 版本都能安全接受。
   */
  const recordRuntimeTiming = (event: Case3dRuntimeEvent) => {
    const timing = timingRef.current;
    if (event.type === 'case3d:loading') {
      if (!timing.loadingAt) timing.loadingAt = Date.now();
      if (!timing.reportedRuntimeStart) {
        timing.reportedRuntimeStart = true;
        const runtimeStartedAt = timing.loadingAt;
        case3dTrace('3D运行时', '页面至Runtime创建耗时', {
          requestId: config.requestId,
          platform: Platform.OS,
          startPoint: traceStartedAt ? 'preview-page-mounted' : 'viewer-mounted',
          pageToRuntimeMs: phaseDeltaMs(traceStartedAt ?? timing.viewerMountedAt, runtimeStartedAt),
          viewerToRuntimeMs: phaseDeltaMs(timing.viewerMountedAt, runtimeStartedAt),
        });
      }
      return;
    }
    if (event.type === 'case3d:quality-profile') {
      if (event.payload?.qualityPhase === 'target-ready' && !timing.targetReadyAt) {
        timing.targetReadyAt = Date.now();
      }
      return;
    }
    if (event.type === 'case3d:model-loaded') {
      if (!timing.modelLoadedAt) timing.modelLoadedAt = Date.now();
      if (timing.reportedSegment) return;
      timing.reportedSegment = true;
      case3dTrace('3D运行时', '分段耗时', {
        requestId: config.requestId,
        runtimeScene: config.mode,
        layerMode: config.mode === 'single' && config.backgroundTextureUri && config.foregroundTextureUri ? 'dual' : 'single',
        hasBackgroundTexture: config.mode === 'single' ? Boolean(config.backgroundTextureUri) : false,
        hasForegroundTexture: config.mode === 'single' ? Boolean(config.foregroundTextureUri) : false,
        hasRingTexture: config.mode === 'single' ? Boolean(config.ringTextureUri) : false,
        appliedBackground: event.payload?.appliedBackground,
        appliedForeground: event.payload?.appliedForeground,
        totalMs: phaseDeltaMs(timing.bundleRequestAt, timing.modelLoadedAt),
        bundleMs: phaseDeltaMs(timing.bundleRequestAt, timing.bundleReadyAt),
        documentWriteMs: phaseDeltaMs(timing.bundleReadyAt, timing.documentReadyAt),
        webViewStartMs: phaseDeltaMs(timing.documentReadyAt, timing.loadingAt),
        targetPixelsMs: phaseDeltaMs(timing.loadingAt, timing.targetReadyAt),
        texturesAndModelMs: phaseDeltaMs(timing.targetReadyAt, timing.modelLoadedAt),
      });
    }
  };

  /** 解析并过滤 Runtime 事件；过期 requestId 不得影响当前预览状态。 */
  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as Case3dRuntimeEvent;
      if (payload.requestId === config.requestId) {
        sawRuntimeLoadingRef.current = true;
        recordRuntimeTiming(payload);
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
