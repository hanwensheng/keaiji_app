// 工作区导出边界：只管理离屏截图；保存、提交与导航由页面组装的事务 Hook 负责。
import { useCallback, useEffect, useRef, useState } from 'react';
import { PixelRatio, Platform, type View } from 'react-native';
import { setStatusBarStyle } from 'expo-status-bar';
import { captureRef } from 'react-native-view-shot';
import { case3dElapsedMs, case3dTrace, debugLog } from '@/api';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy/document/constants';
import type { DiyDraft, DiyElement } from '@/features/diy/document/types';
import { FACTORY_BLEED_EXPORT_PX } from '@/features/factory-composite/constants';
import { resolveLineArtPixelSize } from '@/features/factory-composite/line-art-size';

type ExportLayerMode = "composite" | "foreground" | "background";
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
 * contain 元素内容不满框、文字/贴纸无周围内容可延伸,不做外扩。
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

async function waitForExportCanvasReady(readyRef: { current: boolean }) {
  const startedAt = Date.now();
  while (!readyRef.current) {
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
) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      captureRef(target, options),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("DIY export capture timed out")),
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


/** 串行截图事务：同步草稿快照→挂载离屏画布→等待就绪→截图→finally卸载。
 * 原重试、超时和单/双层输出顺序完整迁入，不并行截图，不复用旧成图。
 * 跨事务共享忙状态由页面注入，专用锁归对应事务 Hook；取消标记仅控制提交截图的有限重试。
 */
export function useDiyExport({ getCurrentDraft, isDualMode }: {
  getCurrentDraft: () => DiyDraft | null | undefined;
  isDualMode: boolean;
}) {
  const exportCanvasRef = useRef<View>(null);
  const exportTextureAtlasRef = useRef<View>(null);
  const exportQueueRef = useRef<Promise<void>>(Promise.resolve());
  const exportCanvasReadyRef = useRef(false);
  const submitExportCancelledRef = useRef(false);
  // 取消标记只由提交重试消费，因此归截图 Hook 所有；不取消正在执行的 captureRef。
  useEffect(() => {
    submitExportCancelledRef.current = false;
    return () => { submitExportCancelledRef.current = true; };
  }, []);
  const [exportLayerMode, setExportLayerMode] = useState<ExportLayerMode>('composite');
  const [exportCanvasMounted, setExportCanvasMounted] = useState(false);
  const [exportDraftSnapshot, setExportDraftSnapshot] = useState<DiyDraft | null>(null);
  const [exportCanvasSize, setExportCanvasSize] = useState<{ width: number; height: number } | null>(null);

  const captureCanvasForExport = useCallback(
    async (mode: ExportLayerMode, result: ExportCaptureResult = "tmpfile") => {
      const latestDraft = getCurrentDraft();
      if (!latestDraft) {
        throw new Error("latest draft is unavailable for export");
      }

      // 草稿 ref 是编辑事务的同步真值。显式锁定调用瞬间的对象快照，避免
      // “翻转后立即确认”时隐藏画布仍读取上一轮 React render 的 draft。
      setExportDraftSnapshot(latestDraft);
      setExportLayerMode(mode);
      exportCanvasReadyRef.current = false;
      setExportCanvasMounted(true);

      // 工厂印刷图按该机型线稿图的实际像素尺寸导出，上下左右各留出血位；
      // 与编辑画布“线稿图拉伸铺满”的所见即所得一致。预览合成图与 web 降级
      // 路径保持屏幕级分辨率，解析失败时同样回退，不阻塞用户流程。
      // exportPixelSize = 线稿区像素(合成/native 目标)；exportRenderSize =
      // 导出画布渲染尺寸(点/dp)。两平台 view-shot 输出像素语义不同
      // (iOS width/height 被当“点”再乘屏密度、Android 精确当像素)，
      // 统一改为“画布渲染成像素/屏密度、截图按画布物理尺寸输出”，
      // 使两端截图像素都恰好等于线稿像素，避免 iOS 导出 3 倍大文件。
      let exportPixelSize: { width: number; height: number } | null = null;
      let exportRenderSize: { width: number; height: number } | null = null;

      try {
        if (result === "tmpfile" && mode !== "composite") {
          const lineArtSize = await traceDiyExportStage(
            "线稿尺寸查询",
            mode,
            () => resolveLineArtPixelSize(
              latestDraft.product.caseLineImageUri,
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
            // RN 长度单位是"点/dp":物理像素 = 点/dp × 屏密度。渲染尺寸取
            // 像素/屏密度,view-shot 不传 width/height 时按画布物理尺寸输出,
            // 即两平台都得到 exportPixelSize 像素;少部分机型密度非整数引起
            // 的 1px 舍入由合成侧的 targetWidth/targetHeight(精确线稿像素)兜底。
            exportRenderSize = {
              width: Math.round(exportPixelSize.width / PixelRatio.get()),
              height: Math.round(exportPixelSize.height / PixelRatio.get()),
            };
          }
        }

        setExportCanvasSize(exportRenderSize);

        // 本地素材已在编辑画布中完成解码。导出只等待 React 提交新模式和
        // 原生完成一轮布局，不再依赖 Android MaskedView 不稳定的 onLoadEnd。
        await waitForNextFrame();
        await traceDiyExportStage(
          "画布就绪等待",
          mode,
          () => waitForExportCanvasReady(exportCanvasReadyRef),
        );
        await waitForNextFrame(30);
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
          // 不再传 width/height:iPhone 密度为 2/3,view-shot 会把该值当“点”
          // 输出 width×密度 像素(文件 3 倍偏大,Android 又精确当像素,行为不一致);
          // 画布已按像素/密度渲染,交由画布物理尺寸决定输出像素。
          captureOptions.useRenderInContext = true;
        } else if (captureTargetRef === exportCanvasRef.current) {
          // 离屏导出画布统一走 renderInContext:composite 预览图同样在屏幕外渲染。
          // iOS Fabric 下 drawViewHierarchyInRect:afterScreenUpdates: 对离屏大视图
          // 返回失败（"The view cannot be captured..."），renderInContext 官方注释
          // 明确 work for large views，success 恒 YES；Android 忽略该参数不受影响。
          captureOptions.useRenderInContext = true;
        }

        return await traceDiyExportStage(
          "captureRef截图",
          mode,
          () => captureRefWithTimeout(captureTargetRef, captureOptions),
        );
      } finally {
        setExportCanvasSize(null);
        setExportCanvasMounted(false);
        exportCanvasReadyRef.current = false;
        await waitForNextFrame(20);
        setExportDraftSnapshot(null);
      }
    },
    [getCurrentDraft],
  );

  const performCaptureOrderPrintImages = useCallback(
    async (options?: { textureResult?: ExportCaptureResult }) => {
      const textureResult = options?.textureResult ?? "tmpfile";

      try {
        await waitForNextFrame(80);
        const compositeUri = await captureCanvasForExport("composite");

        if (!isDualMode) {
          const foregroundUri = await captureCanvasForExport(
            "foreground",
            textureResult,
          );

          if (!compositeUri || !foregroundUri) {
            throw new Error("single-layer export is incomplete");
          }

          return {
            renderedPreviewUri: compositeUri,
            printImg1Uri: foregroundUri,
            printImg2Uri: undefined,
          };
        }

        const backgroundUri = await captureCanvasForExport(
          "background",
          textureResult,
        );
        const foregroundUri = await captureCanvasForExport(
          "foreground",
          textureResult,
        );

        if (!compositeUri || !backgroundUri || !foregroundUri) {
          throw new Error("dual-layer export is incomplete");
        }

        return {
          renderedPreviewUri: compositeUri,
          printImg1Uri: backgroundUri,
          printImg2Uri: foregroundUri,
        };
      } finally {
        setExportLayerMode("composite");
      }
    },
    [captureCanvasForExport, isDualMode],
  );

  const captureOrderPrintImages = useCallback(
    async (options?: { textureResult?: ExportCaptureResult; traceSource?: "preview" | "submit" | "save" }) => {
      const previousTask = exportQueueRef.current;
      const queuedAt = Date.now();
      case3dTrace("DIY导出", "截图任务入队", {
        source: options?.traceSource ?? "未标记",
        platform: Platform.OS,
      });
      const currentTask = previousTask
        .catch(() => undefined)
        .then(async () => {
          const startedAt = Date.now();
          case3dTrace("DIY导出", "截图开始", {
            source: options?.traceSource ?? "未标记",
            platform: Platform.OS,
            queueWaitMs: case3dElapsedMs(queuedAt),
          });

          try {
            const result = await performCaptureOrderPrintImages(options);
            case3dTrace("DIY导出", "截图完成", {
              source: options?.traceSource ?? "未标记",
              platform: Platform.OS,
              durationMs: case3dElapsedMs(startedAt),
              hasPreview: Boolean(result.renderedPreviewUri),
              hasPrintImg1: Boolean(result.printImg1Uri),
              hasPrintImg2: Boolean(result.printImg2Uri),
            });
            return result;
          } catch (error) {
            case3dTrace("DIY导出", "截图失败", {
              source: options?.traceSource ?? "未标记",
              platform: Platform.OS,
              durationMs: case3dElapsedMs(startedAt),
              message: error instanceof Error ? error.message : String(error),
            }, "error");
            throw error;
          }
        });

      exportQueueRef.current = currentTask.then(
        () => undefined,
        () => undefined,
      );

      return currentTask;
    },
    [performCaptureOrderPrintImages],
  );

  /**
   * 提交制作必须拿到完整的最新导出结果。
   * 原生 Image 在 iOS/Android 上可能在导出画布首次挂载后才完成解码，
   * 因此一次 capture 失败不能被当作业务失败；这里允许有限次数重试。
   * 不回退旧导出结果，避免用户刚改完图却提交了旧成图。
   * 重试耗尽必须退出 loading，不能让页面永久停留在“正在生成”。
   */
  const captureOrderPrintImagesForSubmit = useCallback(async () => {
    for (let attempt = 1; attempt <= SUBMIT_EXPORT_MAX_ATTEMPTS; attempt += 1) {
      // 同时覆盖卸载发生在重试等待期间的情况，不能仅在 catch 时检查。
      if (submitExportCancelledRef.current) {
        throw new Error("DIY submit export cancelled");
      }
      try {
        return await captureOrderPrintImages({ traceSource: "submit" });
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
  }, [captureOrderPrintImages]);

  return { exportCanvasRef, exportTextureAtlasRef, exportCanvasReadyRef,
    exportLayerMode, exportCanvasMounted, exportDraftSnapshot, exportCanvasSize,
    captureOrderPrintImages, captureOrderPrintImagesForSubmit };
}
