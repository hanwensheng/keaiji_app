// 工作区导出边界：只管理离屏截图；保存、提交与导航由页面组装的事务 Hook 负责。
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, PixelRatio, Platform, type View } from 'react-native';
import { setStatusBarStyle } from 'expo-status-bar';
import { captureRef } from 'react-native-view-shot';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { case3dElapsedMs, case3dTrace, debugLog } from '@/api';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy/document/constants';
import type { DiyDraft, DiyElement, DiySceneKey } from '@/features/diy/document/types';
import { FACTORY_BLEED_EXPORT_PX } from '@/features/factory-composite/constants';
import { resolveLineArtPixelSize } from '@/features/factory-composite/line-art-size';

import {
  buildExportSnapshot, buildPrintExportPlan, isExportSnapshotCurrent,
  createPrintExportVersion, createPreviewExportVersion, getReusablePrintExports,
  acquireDiyExportAssetLease,
  type ExportLayerMode, type ExportSnapshot,
} from '@/features/diy/export/snapshot';
import { adoptDiyTemporaryExportFile, discardDiyGeneratedExportFile, releaseDiyTemporaryExportFiles } from '@/features/diy/export/temporary-files';
import { readDiyPngPixelSize } from '@/features/diy/export/png-size';
import { isDiyExportFileAvailable } from '@/features/diy/export/files';
import { buildPreviewExportPlan } from '@/features/diy/export/preview-plan';
import type { Case3dRenderQuality } from '@/features/case-3d/types';
export type SubmitExportStage = 'prepare' | 'check' | 'background' | 'foreground' | 'save';
type ExportCaptureResult = "tmpfile" | "data-uri";
/**
 * 工厂图导出出血位开关(当前禁用,2026-08-27)。
 *
 * 出血的本义:用户手动把图片拖大超出画布时,切割线附近是图片中段,图片仍有
 * 内容可延伸到切割线外,出血能防止工厂切割误差切掉贴边内容。
 *
 * 但对"双击铺满"的 cover 图片,受限维度精确填满显示框,贴图片边缘的内容永远
 * 贴框边——外扩出血只会把贴边内容推出切割线(合成图呈现放大效果,与预览不一致),
 * 无法真正保护内容。此时所见即所得优先:导出图 = 线稿区,合成时居中放入定位图,
 * 四周留白,预览与成品严格一致。
 *
 * 未来若恢复:置为 true 前必须先解决"cover 贴边内容的出血保护"策略
 * (需要图片存在可向切割线外延伸的内容,如用户手动放大的图片)。
 */
export const FACTORY_EXPORT_BLEED_ENABLED = false;

/**
 * 判断是否为"铺满整个画布的 cover 图片"。工厂图导出时这类元素向外扩展
 * 覆盖出血区:cover 裁剪窗口变大只会多露出图片周围一圈内容(中心锚定),
 * 编辑时贴边的内容因此退到出血带内,工厂切割误差不会切到设计内容。
 * contain 元素内容不满框、文字无周围内容可延伸,不做外扩。
 */
export function isFullBleedCoverImageElement(element: DiyElement) {
  if (
    (element.type !== "image" && element.type !== "cutout") ||
    element.contentMode !== "cover"
  ) {
    return false;
  }

  const { x, y, width, height, rotation } = element.transform;

  return (
    rotation === 0 &&
    x <= 0 &&
    y <= 0 &&
    x + width >= DIY_CANVAS_WIDTH &&
    y + height >= DIY_CANVAS_HEIGHT
  );
}

const EXPORT_LAYER_CAPTURE_DELAY_MS = 120;
const EXPORT_CAPTURE_TIMEOUT_MS = 15000;
const SUBMIT_EXPORT_RETRY_DELAY_MS = 700;
const SUBMIT_EXPORT_MAX_ATTEMPTS = 3;
export const SAVE_EXPORT_MAX_ATTEMPTS = Platform.OS === "android" ? 3 : 2;
export const SAVED_EXPORT_CAPTURE_RESULT: ExportCaptureResult =
  Platform.OS === "web" ? "data-uri" : "tmpfile";

export async function waitForNextFrame(ms = EXPORT_LAYER_CAPTURE_DELAY_MS) {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitBeforeExportRetry(attempt: number) {
  const delay = Math.min(
    SUBMIT_EXPORT_RETRY_DELAY_MS * Math.max(attempt, 1),
    3000,
  );
  await new Promise<void>((resolve) => setTimeout(resolve, delay));
  await waitForNextFrame(80);
}

async function waitForExportCanvasReady(readyRef: { current: boolean }, assertActive: () => void) {
  const startedAt = Date.now();
  while (!readyRef.current) {
    assertActive();
    if (Date.now() - startedAt >= EXPORT_CAPTURE_TIMEOUT_MS) {
      throw new Error("DIY export canvas preparation timed out");
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 30));
  }
}

async function traceDiyExportStage<T>(
  stage: string,
  mode: ExportLayerMode,
  operation: () => Promise<T>,
) {
  const startedAt = Date.now();
  case3dTrace("DIY导出", `${stage}开始`, { mode, platform: Platform.OS });

  try {
    const result = await operation();
    case3dTrace("DIY导出", `${stage}完成`, {
      mode,
      platform: Platform.OS,
      durationMs: case3dElapsedMs(startedAt),
    });
    return result;
  } catch (error) {
    case3dTrace("DIY导出", `${stage}失败`, {
      mode,
      platform: Platform.OS,
      durationMs: case3dElapsedMs(startedAt),
      message: error instanceof Error ? error.message : String(error),
    }, "error");
    throw error;
  }
}

async function captureRefWithTimeout(
  target: Parameters<typeof captureRef>[0],
  options: Parameters<typeof captureRef>[1],
  nativeTaskRef: { current: Promise<unknown> },
) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  let expired = false;
  const nativeTask = captureRef(target, options);
  // 超时只结束 JS 等待，不能取消 native；尾任务真正结束前禁止复用同一画布。
  nativeTaskRef.current = nativeTask.then((uri) => {
    if (expired && options?.result === 'tmpfile') discardDiyGeneratedExportFile(uri);
  }, () => undefined);
  try {
    return await Promise.race([
      nativeTask,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => { expired = true; reject(new Error("DIY export capture timed out")); },
          EXPORT_CAPTURE_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    setStatusBarStyle("dark");
  }
}

/** 原生截图先校验真实像素；精确命中时避免再次解码、缩放、编码 PNG。 */
async function normalizePrintImageSize(uri: string, pixelSize: { width: number; height: number }) {
  const actual = readDiyPngPixelSize(uri);
  case3dTrace('DIY导出', '印刷图实际像素校验', {
    actualWidth: actual?.width, actualHeight: actual?.height,
    targetWidth: pixelSize.width, targetHeight: pixelSize.height,
    resizeRequired: actual?.width !== pixelSize.width || actual?.height !== pixelSize.height,
  });
  if (actual?.width === pixelSize.width && actual.height === pixelSize.height) return uri;
  try {
    const result = await manipulateAsync(uri,
      [{ resize: { width: pixelSize.width, height: pixelSize.height } }],
      { compress: 1, format: SaveFormat.PNG });
    try { return adoptDiyTemporaryExportFile(result.uri); }
    catch (error) { discardDiyGeneratedExportFile(result.uri); throw error; }
  } finally {
    // 缩放/编码失败也必须释放原始截图，外层尚未拿到该层 URI。
    discardDiyGeneratedExportFile(uri);
  }
}


/** 串行截图事务：同步草稿快照→挂载离屏画布→等待就绪→截图→finally卸载。
 * 原重试、超时和单/双层输出顺序完整迁入，不并行截图，仅复用输入与渲染版本匹配的完整成图。
 * 预览/印刷共用队列；页面后台/卸载递增代次，提交有限重试沿用同一请求代次。
 */
export function useDiyExport({ getCurrentDraft, isDualMode }: {
  getCurrentDraft: () => DiyDraft | null | undefined;
  isDualMode: boolean;
}) {
  const exportCanvasRef = useRef<View>(null);
  const exportTextureAtlasRef = useRef<View>(null);
  const exportQueueRef = useRef<Promise<void>>(Promise.resolve());
  const exportCanvasReadyRef = useRef(false);
  const nativeTaskRef = useRef<Promise<unknown>>(Promise.resolve());
  const exportGenerationRef = useRef(0);
  const mountedRef = useRef(true);
  const renderIdRef = useRef(0);
  const [exportRenderId, setExportRenderId] = useState(0);
  const [exportPreviewScene, setExportPreviewScene] = useState<DiySceneKey>();
  const submitExportCancelledRef = useRef(false);
  // 后台/卸载使排队与运行任务失效；恢复后新请求使用新代次，不复活旧请求。
  useEffect(() => {
    mountedRef.current = true;
    submitExportCancelledRef.current = false;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        exportGenerationRef.current += 1;
        submitExportCancelledRef.current = true;
      } else {
        submitExportCancelledRef.current = false;
      }
    });
    return () => {
      mountedRef.current = false;
      exportGenerationRef.current += 1;
      submitExportCancelledRef.current = true;
      subscription.remove();
    };
  }, []);

  const assertExportActive = useCallback((generation: number, isCancelled?: () => boolean) => {
    if (!mountedRef.current || generation !== exportGenerationRef.current ||
      (AppState.currentState && AppState.currentState !== 'active') || isCancelled?.()) {
      throw new Error('DIY export cancelled');
    }
  }, []);

  /** 两类导出共用唯一队列；失败恢复队列，native 超时尾任务单独等待排空。
   * 原生永久不回调时后续请求超时报错，不能冒险并发复用隐藏画布。 */
  const enqueueCapture = useCallback(<T,>(operation: (assertActive: () => void) => Promise<T>, isCancelled?: () => boolean) => {
    const queuedAt = Date.now();
    const generation = exportGenerationRef.current;
    const assertActive = () => assertExportActive(generation, isCancelled);
    const task = exportQueueRef.current.catch(() => undefined).then(async () => {
      assertActive();
      case3dTrace('DIY导出', '队列等待完成', { durationMs: case3dElapsedMs(queuedAt) });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([nativeTaskRef.current, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('DIY native capture is still pending')), EXPORT_CAPTURE_TIMEOUT_MS);
        })]);
      } finally {
        if (timer) clearTimeout(timer);
      }
      assertActive();
      return operation(assertActive);
    });
    exportQueueRef.current = task.then(() => undefined, () => undefined);
    return task;
  }, [assertExportActive]);
  const [exportLayerMode, setExportLayerMode] = useState<ExportLayerMode>('composite');
  const [exportCanvasMounted, setExportCanvasMounted] = useState(false);
  const [exportSnapshot, setExportSnapshot] = useState<ExportSnapshot | null>(null);
  const [exportCanvasSize, setExportCanvasSize] = useState<{ width: number; height: number } | null>(null);

  const captureCanvasForExport = useCallback(
    async (snapshot: ExportSnapshot, mode: ExportLayerMode, result: ExportCaptureResult = "tmpfile",
      assertActive: () => void = () => {}, previewPixelSize?: { width: number; height: number }, previewScene?: DiySceneKey) => {
      assertActive();
      // 合成/背景/前景共用队列开始时的输入，不在每张截图前重新读取草稿。
      const renderId = ++renderIdRef.current;
      setExportRenderId(renderId);
      setExportPreviewScene(snapshot.craftMode === 'dual' ? previewScene : undefined);
      setExportSnapshot(snapshot);
      setExportLayerMode(mode);
      exportCanvasReadyRef.current = false;
      setExportCanvasMounted(true);

      // 工厂印刷图按该机型线稿图的实际像素尺寸导出，上下左右各留出血位；
      // 与编辑画布“线稿图拉伸铺满”的所见即所得一致。预览合成图与 web 降级
      // 路径保持屏幕级分辨率，解析失败时同样回退，不阻塞用户流程。
      // 画布以目标像素 / 屏密度布局；Android 在首次 PNG 编码前精确缩放，
      // iOS 保持点/dp 语义。最后读取 PNG 文件头，只有像素不符才二次编码。
      let exportPixelSize: { width: number; height: number } | null = null;
      let exportRenderSize: { width: number; height: number } | null = null;

      try {
        if (previewPixelSize) {
          // floor 保证物理长边不超过画质上限；view-shot 不传平台语义不同的 width/height。
          exportPixelSize = previewPixelSize;
          exportRenderSize = {
            width: Math.max(1, Math.floor(previewPixelSize.width / PixelRatio.get())),
            height: Math.max(1, Math.floor(previewPixelSize.height / PixelRatio.get())),
          };
        } else if (result === "tmpfile" && mode !== "composite") {
          const lineArtSize = await traceDiyExportStage(
            "线稿尺寸查询",
            mode,
            () => resolveLineArtPixelSize(
              snapshot.draft.product.caseLineImageUri,
            ),
          );

          if (lineArtSize) {
            // 出血位受 FACTORY_EXPORT_BLEED_ENABLED 开关控制;禁用时导出图 = 线稿区
            // 实际像素,与编辑预览严格所见即所得(合成时居中放入定位图,四周留白)。
            const bleedPx = FACTORY_EXPORT_BLEED_ENABLED
              ? FACTORY_BLEED_EXPORT_PX
              : 0;
            exportPixelSize = {
              width: lineArtSize.width + bleedPx * 2,
              height: lineArtSize.height + bleedPx * 2,
            };
            // RN 长度单位为点/dp，先按目标像素 / 屏密度渲染。
            exportRenderSize = {
              // 布局尺寸向下取整，避免离屏 View 主动超过目标像素；最终文件
              // 仍由 normalizePrintImageSize 精确归一化。
              width: Math.max(1, Math.floor(exportPixelSize.width / PixelRatio.get())),
              height: Math.max(1, Math.floor(exportPixelSize.height / PixelRatio.get())),
            };
          }
        }

        assertActive();
        setExportCanvasSize(exportRenderSize);

        // 本地素材已在编辑画布中完成解码。导出只等待 React 提交新模式和
        // 原生完成一轮布局，不再依赖 Android MaskedView 不稳定的 onLoadEnd。
        await traceDiyExportStage('画布挂载与首帧', mode, () => waitForNextFrame());
        await traceDiyExportStage(
          "画布就绪等待",
          mode,
          () => waitForExportCanvasReady(exportCanvasReadyRef, assertActive),
        );
        await waitForNextFrame(30);
        assertActive();
        const captureTargetRef =
          result === "data-uri" && mode !== "composite"
            ? exportTextureAtlasRef.current
            : exportCanvasRef.current;

        if (!captureTargetRef) {
          throw new Error("export canvas is unavailable");
        }

        const captureOptions: Parameters<typeof captureRefWithTimeout>[1] = {
          format: "png",
          quality: 1,
          result,
        };

        if (exportPixelSize) {
          captureOptions.useRenderInContext = true;
          // Android 原生在 PNG 编码前按此像素尺寸缩放，省去第二次完整 PNG 编码。
          // iOS 参数使用点，保留画布物理尺寸路径并校验实际输出。
          if (Platform.OS === 'android' && !previewPixelSize && mode !== 'composite') {
            captureOptions.width = exportPixelSize.width;
            captureOptions.height = exportPixelSize.height;
          }
        } else if (captureTargetRef === exportCanvasRef.current) {
          // 离屏导出画布统一走 renderInContext:composite 预览图同样在屏幕外渲染。
          // iOS Fabric 下 drawViewHierarchyInRect:afterScreenUpdates: 对离屏大视图
          // 返回失败（"The view cannot be captured..."），renderInContext 官方注释
          // 明确 work for large views，success 恒 YES；Android 忽略该参数不受影响。
          captureOptions.useRenderInContext = true;
        }

        const rawUri = await traceDiyExportStage(
          "captureRef截图",
          mode,
          () => captureRefWithTimeout(captureTargetRef, captureOptions, nativeTaskRef),
        );

        let capturedUri = rawUri;
        if (result === 'tmpfile') {
          try { capturedUri = adoptDiyTemporaryExportFile(rawUri); }
          catch (error) { discardDiyGeneratedExportFile(rawUri); throw error; }
        }

        if (exportPixelSize && !previewPixelSize && mode !== "composite" && result === "tmpfile") {
          return await traceDiyExportStage(
            "印刷图尺寸归一化",
            mode,
            () => normalizePrintImageSize(capturedUri, exportPixelSize!),
          );
        }

        return capturedUri;
      } finally {
        // 立即让旧原生 ready 回调失效，避免污染下一次挂载。
        renderIdRef.current += 1;
        exportCanvasReadyRef.current = false;
        if (mountedRef.current) {
          setExportCanvasSize(null);
          setExportCanvasMounted(false);
          setExportSnapshot(null);
          await waitForNextFrame(20);
        }
      }
    },
    [],
  );

  const performCaptureOrderPrintImages = useCallback(
    async (options?: { textureResult?: ExportCaptureResult; onStage?: (stage: SubmitExportStage) => void }, assertActive: () => void = () => {}) => {
      const latestDraft = getCurrentDraft();
      if (!latestDraft) {
        throw new Error("latest draft is unavailable for export");
      }
      assertActive();
      if (options?.textureResult !== 'data-uri') {
        options?.onStage?.('check');
        const reused = getReusablePrintExports(latestDraft, isDiyExportFileAvailable);
        case3dTrace('DIY导出', '制作文件版本检查', { reused: !!reused,
          hasVersion: !!latestDraft.exports.printExportVersion,
          versionMatches: latestDraft.exports.printExportVersion === createPrintExportVersion(latestDraft) });
        if (reused) {
          case3dTrace('DIY导出', '复用制作文件', { platform: Platform.OS });
          return { ...reused, isExportCancelled: () => { try { assertActive(); return false; } catch { return true; } } };
        }
      }
      const snapshot = buildExportSnapshot(latestDraft, isDualMode ? 'dual' : 'single');
      const releaseAssetLease = acquireDiyExportAssetLease(Object.values(snapshot.assetUris));
      const plan = buildPrintExportPlan(snapshot.craftMode);
      const textureResult = options?.textureResult ?? "tmpfile";
      const images: Partial<Record<ExportLayerMode, string>> = {};

      try {
        await waitForNextFrame(80);
        for (const layer of plan) {
          options?.onStage?.(layer === 'composite' ? 'prepare' : layer);
          images[layer] = await captureCanvasForExport(
            snapshot, layer, layer === 'composite' ? 'tmpfile' : textureResult, assertActive,
          );
          if (!images[layer]) {
            throw new Error(snapshot.craftMode + "-layer export is incomplete");
          }
        }
        assertActive();
        // 签名随结果进入领域保存门禁，覆盖截图返回到开始写盘之间的窗口。
        if (!isExportSnapshotCurrent(snapshot, getCurrentDraft())) {
          throw new Error("DIY export snapshot is outdated");
        }
        return {
          expectedExportSignature: snapshot.signature,
          printExportVersion: createPrintExportVersion(snapshot.draft),
          isExportCancelled: () => { try { assertActive(); return false; } catch { return true; } },
          renderedPreviewUri: images.composite!,
          printImg1Uri: (snapshot.craftMode === 'dual' ? images.background : images.foreground)!,
          printImg2Uri: snapshot.craftMode === 'dual' ? images.foreground : undefined,
        };
      } catch (error) {
        releaseDiyTemporaryExportFiles(Object.values(images));
        throw error;
      } finally {
        releaseAssetLease();
        if (mountedRef.current) setExportLayerMode("composite");
      }
    },
    [captureCanvasForExport, getCurrentDraft, isDualMode],
  );

  const captureOrderPrintImages = useCallback(
    async (options?: { textureResult?: ExportCaptureResult; traceSource?: "submit" | "save"; onStage?: (stage: SubmitExportStage) => void; isCancelled?: () => boolean }) => {
      const queuedAt = Date.now();
      return enqueueCapture(async (assertActive) => {
        const startedAt = Date.now();
        case3dTrace('DIY导出', '截图开始', { source: options?.traceSource, queueWaitMs: case3dElapsedMs(queuedAt) });
        try {
          const images = await performCaptureOrderPrintImages(options, assertActive);
          case3dTrace('DIY导出', '截图完成', { source: options?.traceSource, durationMs: case3dElapsedMs(startedAt) });
          return images;
        } catch (error) {
          case3dTrace('DIY导出', '截图失败', { source: options?.traceSource, durationMs: case3dElapsedMs(startedAt) }, 'error');
          throw error;
        }
      }, options?.isCancelled);
    },
    [enqueueCapture, performCaptureOrderPrintImages],
  );

  /** 临时预览只有场景纹理，字段不兼容印刷回填，避免误传给 saveNow/submitDraft。 */
  const capturePreviewTextures = useCallback((options?: {
    activeScene?: DiySceneKey; renderQuality?: Case3dRenderQuality; isCancelled?: () => boolean;
  }) => enqueueCapture(async (assertActive) => {
    const startedAt = Date.now();
    const current = getCurrentDraft();
    if (!current) throw new Error('latest draft is unavailable for preview');
    // 展示复用可见画布的持久预览 URI 与变体缓存；正式印刷入口仍固定原图。
    const snapshot = buildExportSnapshot(current, isDualMode ? 'dual' : 'single', 'preview');
    const releaseAssetLease = acquireDiyExportAssetLease(Object.values(snapshot.assetUris));
    const plan = buildPreviewExportPlan(snapshot.craftMode, options?.activeScene, options?.renderQuality);
    const images: Partial<Record<ExportLayerMode, string>> = {};
    case3dTrace('DIY预览', '临时纹理开始', {
      layers: plan.layers, pixelSize: plan.pixelSize, assetSource: 'preview',
      previewAssetCount: snapshot.draft.assets.filter(asset => asset.previewUri).length,
    });
    try {
      for (const layer of plan.layers) {
        images[layer] = await captureCanvasForExport(snapshot, layer, 'tmpfile', assertActive, plan.pixelSize, options?.activeScene);
        if (!images[layer]) throw new Error('DIY preview texture is incomplete');
      }
      assertActive();
      if (!isExportSnapshotCurrent(snapshot, getCurrentDraft())) throw new Error('DIY preview snapshot is outdated');
      case3dTrace('DIY预览', '临时纹理完成', { durationMs: case3dElapsedMs(startedAt) });
      return { activeScene: options?.activeScene, imageUri: images.composite, draft: snapshot.draft, expectedExportSignature: snapshot.signature,
        backgroundTextureUri: images.background, foregroundTextureUri: images.foreground };
    } catch (error) {
      // 失败批次不交给 session；已完成的临时图可立即释放，native 超时尾图由 capture 边界释放。
      releaseDiyTemporaryExportFiles(Object.values(images));
      throw error;
    } finally {
      releaseAssetLease();
      if (mountedRef.current) setExportLayerMode('composite');
    }
  }, options?.isCancelled), [captureCanvasForExport, enqueueCapture, getCurrentDraft, isDualMode]);

  /** 普通保存只生成展示图；完整成品纹理不按当前编辑场景裁减，不进入印刷字段。 */
  const captureDraftPreviewImages = useCallback(async (options?: { isCancelled?: () => boolean }) => {
    const textures = await capturePreviewTextures({
      renderQuality: 'balanced', isCancelled: options?.isCancelled,
    });
    return {
      expectedExportSignature: textures.expectedExportSignature,
      previewExportVersion: createPreviewExportVersion(textures.draft),
      isExportCancelled: options?.isCancelled,
      renderedPreviewUri: textures.imageUri!,
      previewBackgroundTextureUri: textures.backgroundTextureUri,
      previewForegroundTextureUri: textures.foregroundTextureUri,
    };
  }, [capturePreviewTextures]);

  const onExportRenderReadyChange = useCallback((renderId: number, ready: boolean) => {
    if (mountedRef.current && renderIdRef.current === renderId) exportCanvasReadyRef.current = ready;
  }, []);

  /**
   * 提交制作必须拿到完整的最新导出结果。
   * 原生 Image 在 iOS/Android 上可能在导出画布首次挂载后才完成解码，
   * 因此一次 capture 失败不能被当作业务失败；这里允许有限次数重试。
   * 不回退旧导出结果，避免用户刚改完图却提交了旧成图。
   * 重试耗尽必须退出 loading，不能让页面永久停留在“正在生成”。
   */
  const captureOrderPrintImagesForSubmit = useCallback(async (onStage?: (stage: SubmitExportStage) => void) => {
    const generation = exportGenerationRef.current;
    for (let attempt = 1; attempt <= SUBMIT_EXPORT_MAX_ATTEMPTS; attempt += 1) {
      // 同时覆盖卸载发生在重试等待期间的情况，不能仅在 catch 时检查。
      assertExportActive(generation);
      if (submitExportCancelledRef.current) {
        throw new Error("DIY submit export cancelled");
      }
      try {
        return await captureOrderPrintImages({ traceSource: "submit", onStage });
      } catch (error) {
        if (
          submitExportCancelledRef.current ||
          attempt === SUBMIT_EXPORT_MAX_ATTEMPTS
        ) {
          throw error;
        }

        debugLog(
          "diy-editor",
          "提交截图失败，准备重试",
          {
            attempt,
            message: error instanceof Error ? error.message : String(error),
          },
          "warn",
        );

        await waitBeforeExportRetry(attempt);
      }
    }

    throw new Error("DIY submit export retry limit reached");
  }, [assertExportActive, captureOrderPrintImages]);

  return { exportCanvasRef, exportTextureAtlasRef, exportCanvasReadyRef,
    exportLayerMode, exportCanvasMounted, exportCanvasSize,
    exportDraftSnapshot: exportSnapshot?.draft ?? null,
    exportAssetUriMap: exportSnapshot?.assetUris ?? {},
    exportCraftMode: exportSnapshot?.craftMode,
    exportRenderId, exportPreviewScene, onExportRenderReadyChange, capturePreviewTextures,
    captureDraftPreviewImages, captureOrderPrintImages, captureOrderPrintImagesForSubmit };
}
