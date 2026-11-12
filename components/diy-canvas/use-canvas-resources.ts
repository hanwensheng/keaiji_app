import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import { debugLog } from '@/api';
import { acquireDiyExportAssetLease } from '@/features/diy/export/asset-lease';
import { retainDiyCanvasVariants } from '@/features/diy/image/canvas-variant-cache';
import { resolveDiyCanvasPreviewUri } from '@/features/diy/image/canvas-preview-cache';
import type { DiyElement } from '@/features/diy/document/types';
import { getDiyFlippedImageVariantKey, getResolvedDiyFlippedImageUri, resolveDiyFlippedImageUri } from '@/features/diy/image/flipped-image-cache';
import { resolveDiyLineArtInnerClip, toLineArtPreviewUri, type DiyLineArtInnerClip } from '@/features/diy/image/line-art-inner-clip';

import { getDiyRenderedElement, type DiyCanvasPreview } from './rendered-element';

const PHONE_CASE_IMAGE = require('@/assets/images/default-phone.png');
type FlipVariantRequest = { key: string; uri: string; flipX: boolean; flipY: boolean };

type CanvasResourceOptions = {
  backgroundElements: DiyElement[];
  foregroundElements: DiyElement[];
  assetUriMap: Record<string, string>;
  activeTransformOverride?: DiyCanvasPreview['activeTransformOverride'];
  showCaseOverlay: boolean;
  transparentBackground: boolean;
  caseBaseImageUri?: string;
  caseBackImageUri?: string;
  caseLineImageUri?: string;
  caseRingImageUri?: string;
  caseMaskImageUri?: string;
  onRenderReadyChange?: (ready: boolean) => void;
};

/**
 * 画布异步资源的唯一持有者：模板缓存、最终线稿裁剪与按需翻转变体。
 * 不写入草稿。过期/卸载任务不能刷新资源；隐藏导出沿用原图，不生成翻转预览。
 * 就绪通知用于截图门禁，不能替代图片原生首帧完成的视觉验收。
 */
export function useCanvasResources({
  backgroundElements, foregroundElements, assetUriMap, activeTransformOverride,
  showCaseOverlay, transparentBackground, caseBaseImageUri, caseBackImageUri,
  caseLineImageUri, caseRingImageUri, caseMaskImageUri, onRenderReadyChange,
}: CanvasResourceOptions) {
  // 拖动只改变位置/尺寸/角度，不应重启翻转资源任务；只有翻转方向变化才需要重新解析。
  const activeFlipElementId = activeTransformOverride?.elementId;
  const activeFlipEnabled = Boolean(activeTransformOverride && activeFlipElementId);
  const activeFlipX = activeTransformOverride?.transform.flipX ?? false;
  const activeFlipY = activeTransformOverride?.transform.flipY ?? false;
  const resolveResourceElement = useMemo(() => (element: DiyElement) => activeFlipEnabled && element.id === activeFlipElementId
    ? { ...element, transform: { ...element.transform, flipX: activeFlipX, flipY: activeFlipY } }
    : element, [activeFlipEnabled, activeFlipElementId, activeFlipX, activeFlipY]);
  // 线稿图仅用于展示与圆角检测，统一走 OSS 缩略图(低清)，避免纯 JS 解码高清线稿
  // 阻塞主线程；尺寸读取与合成链路在 workspace 侧仍使用原始高清 URL。
  const lineArtPreviewUri = useMemo(
    () => (caseLineImageUri ? toLineArtPreviewUri(caseLineImageUri) : undefined),
    [caseLineImageUri]
  );
  const templateKey = JSON.stringify([caseBaseImageUri, caseBackImageUri, lineArtPreviewUri, caseRingImageUri, caseMaskImageUri]);
  const [templateState, setTemplateState] = useState<{
    key?: string;
    baseUri?: string;
    backUri?: string;
    lineUri?: string;
    ringUri?: string;
    maskUri?: string;
    clip?: DiyLineArtInnerClip;
  }>({});
  // props 切换的首个 render 就排除旧模板，不能等 effect 才清理旧 URI/轮廓。
  const isCaseTemplateReady = templateState.key === templateKey;
  const currentTemplate = isCaseTemplateReady ? templateState : undefined;
  const resolvedCaseBaseImageUri = currentTemplate?.baseUri ?? caseBaseImageUri;
  const resolvedCaseBackImageUri = currentTemplate?.backUri ?? caseBackImageUri;
  const resolvedCaseLineImageUri = currentTemplate?.lineUri ?? lineArtPreviewUri;
  const resolvedCaseRingImageUri = currentTemplate?.ringUri ?? caseRingImageUri;
  const resolvedCaseMaskImageUri = currentTemplate?.maskUri ?? caseMaskImageUri;
  const [flippedAssetUriMap, setFlippedAssetUriMap] = useState<Record<string, string>>({});
  // 可见画布只保护实际显示素材及模板的派生链。不能把整张 assetUriMap 当引用：
  // 删除最后一个图层后素材记录可能仍在草稿中，继续持有会使临时 PNG 永不释放。
  // 隐藏导出维持整组事务租约，原生读取结束前不参与逐素材回收。
  const retainedSourceKey = showCaseOverlay && !transparentBackground
    ? JSON.stringify([...new Set([
      ...[...backgroundElements, ...foregroundElements].flatMap(element => {
        if (!element.visible) return [];
        const uri = element.type === 'image' || element.type === 'cutout'
          ? assetUriMap[element.assetId] : undefined;
        return uri ? [uri] : [];
      }),
      resolvedCaseBaseImageUri, resolvedCaseBackImageUri, resolvedCaseLineImageUri,
      resolvedCaseRingImageUri, resolvedCaseMaskImageUri,
    ].filter((uri): uri is string => !!uri))].sort())
    : null;
  // 可见画布和隐藏导出都保护实际输入字节，独立于派生 PNG 的缓存租约。
  const retainedFileKey = JSON.stringify([...new Set([...backgroundElements, ...foregroundElements]
    .flatMap(element => element.visible && element.type !== 'text' ? [assetUriMap[element.assetId]] : [])
    .filter(Boolean))].sort());
  useEffect(() => acquireDiyExportAssetLease(JSON.parse(retainedFileKey)), [retainedFileKey]);
  // URI 未变时复用 source 对象，避免素材/抠图状态更新反复刷新 SVG 蒙版图片。
  const caseBackSource = useMemo(() => resolvedCaseBackImageUri || resolvedCaseBaseImageUri
    ? { uri: resolvedCaseBackImageUri ?? resolvedCaseBaseImageUri ?? '' }
    : PHONE_CASE_IMAGE, [resolvedCaseBackImageUri, resolvedCaseBaseImageUri]);
  const caseDisplaySource = useMemo(() => resolvedCaseLineImageUri
    ? { uri: resolvedCaseLineImageUri } : caseBackSource, [resolvedCaseLineImageUri, caseBackSource]);
  const caseOverlaySource = useMemo(() => resolvedCaseLineImageUri
    ? { uri: resolvedCaseLineImageUri }
    : resolvedCaseMaskImageUri ? { uri: resolvedCaseMaskImageUri } : undefined,
  [resolvedCaseLineImageUri, resolvedCaseMaskImageUri]);
  const caseRingSource = useMemo(() => resolvedCaseRingImageUri ? { uri: resolvedCaseRingImageUri } : undefined,
    [resolvedCaseRingImageUri]);
  const isLineArtClipReady =
    !resolvedCaseLineImageUri ||
    isCaseTemplateReady;
  const lineArtInnerClip = currentTemplate?.clip;

  useEffect(() => {
    let cancelled = false;

    void Promise.all([
      resolveCachedDeviceAssetUri(caseBaseImageUri, { strategy: 'fast', priority: 'high' }),
      resolveCachedDeviceAssetUri(caseBackImageUri, { strategy: 'fast', priority: 'high' }),
      // 线稿图仅用于展示与圆角检测，走 OSS 缩略图(低清)即可；
      // 尺寸读取与合成链路在 workspace 侧仍使用原始高清 URL。
      resolveCachedDeviceAssetUri(lineArtPreviewUri, { strategy: 'fast', priority: 'high' }).then(async lineUri => {
        const uri = lineUri || lineArtPreviewUri;
        // 线稿就绪便开始解析，不等待无关的背板、磁环或镜头图下载。
        const clip = cancelled ? undefined : await resolveDiyLineArtInnerClip(uri, lineArtPreviewUri);
        return { uri, clip };
      }),
      resolveCachedDeviceAssetUri(caseRingImageUri, { strategy: 'fast', priority: 'high' }),
      resolveCachedDeviceAssetUri(caseMaskImageUri, { strategy: 'fast', priority: 'high' }),
    ]).then(([baseUri, backUri, lineArt, ringUri, maskUri]) => {
      if (cancelled) {
        return;
      }

      // 图片与轮廓原子发布，禁止先切图片、再在几帧后切蒙版。
      setTemplateState({
        key: templateKey, baseUri: baseUri || caseBaseImageUri, backUri: backUri || caseBackImageUri,
        lineUri: lineArt.uri, ringUri: ringUri || caseRingImageUri, maskUri: maskUri || caseMaskImageUri, clip: lineArt.clip,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [caseBackImageUri, caseBaseImageUri, caseMaskImageUri, caseRingImageUri, lineArtPreviewUri, templateKey]);

  const flipVariantState = useMemo(() => {
    // 双端均使用 SVG，翻转素材都要等待预烘焙变体，避免 iOS 翻转后图层消失。
    if (!showCaseOverlay || transparentBackground) {
      return { requests: [], requiredKeys: [] };
    }

    const requests = new Map<string, FlipVariantRequest>();
    const requiredKeys = new Set<string>();
    const allElements = [...backgroundElements, ...foregroundElements];

    const getElementUri = (element: DiyElement) => {
      if (element.type === 'image' || element.type === 'cutout') {
        return assetUriMap[element.assetId];
      }
      return undefined;
    };
    const addRequest = (uri: string, flipX: boolean, flipY: boolean) => {
      if (!flipX && !flipY) {
        return;
      }
      const key = getDiyFlippedImageVariantKey(uri, flipX, flipY);
      requests.set(key, { key, uri, flipX, flipY });
      requiredKeys.add(key);
    };

    allElements.forEach((sourceElement) => {
      const element = resolveResourceElement(sourceElement);
      const uri = getElementUri(element);
      if (!element.visible || !uri || element.type === 'text') {
        return;
      }
      addRequest(
        uri,
        element.transform.flipX ?? false,
        element.transform.flipY ?? false
      );
    });

    // 选中/拖动不准备未来翻转：三份全尺寸 PNG 会抢占解码与内存，
    // 两张图快速交替操作时负载更明显。仅实际翻转时生成所需变体。

    return {
      requests: [...requests.values()],
      requiredKeys: [...requiredKeys],
    };
  }, [
    assetUriMap, resolveResourceElement,
    backgroundElements,
    foregroundElements,
    showCaseOverlay,
    transparentBackground,
  ]);
  // 使用内容稳定的签名作为 effect 边界，位置/缩放/旋转变化不重启异步任务。
  const flipVariantRequestKey = JSON.stringify(flipVariantState.requests);
  const retainedFlipKey = JSON.stringify(flipVariantState.requiredKeys.map(key => 'flip:' + key).sort());
  // 来源和实际翻转版本共用租约；缓存层额外保留预算内的已完成历史方向。
  // 同图多个副本/两个画布所需的当前方向取并集；导出仍保护完整会话。
  useEffect(() => retainDiyCanvasVariants(retainedSourceKey === null
    ? undefined : JSON.parse(retainedSourceKey), JSON.parse(retainedFlipKey)),
  [retainedSourceKey, retainedFlipKey]);
  // 共享缓存是文件有效性的依据；本地 state 仅负责异步完成后的重新渲染。
  // 不回退到已经被回收的旧 state URI，切回缓存方向也不经历 undefined 中间帧。
  const availableFlippedAssetUriMap = { ...flippedAssetUriMap };
  for (const request of flipVariantState.requests) {
    const uri = getResolvedDiyFlippedImageUri(request.uri, request.flipX, request.flipY);
    if (uri) availableFlippedAssetUriMap[request.key] = uri;
    else delete availableFlippedAssetUriMap[request.key];
  }
  // 草稿加载后即预热两个场景的可见素材，切换场景复用同一缓存任务。
  // 只预热实际使用的翻转版本；不生成未来翻转或高清导出的低清替身。
  const previewWarmupKey = JSON.stringify(showCaseOverlay && !transparentBackground
    ? [...new Set([...backgroundElements, ...foregroundElements].flatMap((sourceElement) => {
      const element = resolveResourceElement(sourceElement);
      if (!element.visible) return [];
      const sourceUri = element.type === 'image' || element.type === 'cutout'
        ? assetUriMap[element.assetId] : undefined;
      if (!sourceUri) return [];
      const flipX = element.transform.flipX ?? false, flipY = element.transform.flipY ?? false;
      const uri = flipX || flipY
        ? availableFlippedAssetUriMap[getDiyFlippedImageVariantKey(sourceUri, flipX, flipY)] : sourceUri;
      return uri ? [uri] : [];
    }))].sort() : []);
  useEffect(() => {
    const uris: string[] = JSON.parse(previewWarmupKey);
    // 预热不写 React 状态；失败由可见画布沿既有规则回退原图。
    void Promise.allSettled(uris.map(resolveDiyCanvasPreviewUri));
  }, [previewWarmupKey]);

  useEffect(() => {
    let cancelled = false;
    const requests: FlipVariantRequest[] = JSON.parse(flipVariantRequestKey);
    // 请求集合变化时先移除已失去来源的 URI，不能等新 native 任务完成才清。
    // 否则 A→B（仍在准备）→A 可能读到已被来源租约回收的旧 A 文件。
    const requestedKeys = new Set(requests.map(request => request.key));
    setFlippedAssetUriMap(current => {
      const retained = Object.entries(current).filter(([key]) => requestedKeys.has(key));
      return retained.length === Object.keys(current).length ? current : Object.fromEntries(retained);
    });
    if (!requests.length) return;
    const startedAt = Date.now();

    void Promise.all(
      requests.map(async (request) => ({
        key: request.key,
        uri: await resolveDiyFlippedImageUri(
          request.uri,
          request.flipX,
          request.flipY
        ),
      }))
    )
      .then((resolvedVariants) => {
        if (cancelled || resolvedVariants.length === 0) {
          return;
        }
        setFlippedAssetUriMap((current) => {
          if (Object.keys(current).length === resolvedVariants.length &&
            resolvedVariants.every((item) => current[item.key] === item.uri)) return current;
          return Object.fromEntries(resolvedVariants.map(item => [item.key, item.uri]));
        });
        debugLog('DIY画布', '实际翻转变体准备完成', {
          count: resolvedVariants.length, durationMs: Date.now() - startedAt, platform: Platform.OS,
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [flipVariantRequestKey]);

  const areFlipVariantsReady = flipVariantState.requiredKeys.every(
    (key) => Boolean(availableFlippedAssetUriMap[key])
  );
  const isCanvasRenderReady = isCaseTemplateReady && isLineArtClipReady && areFlipVariantsReady;

  useEffect(() => {
    onRenderReadyChange?.(isCanvasRenderReady);
    debugLog('DIY画布', '画布就绪状态', {
      ready: isCanvasRenderReady,
      lineArtReady: isLineArtClipReady,
      flipVariantsReady: areFlipVariantsReady,
      platform: Platform.OS,
    });
  }, [areFlipVariantsReady, isCanvasRenderReady, isLineArtClipReady, onRenderReadyChange]);

  return {
    caseBackSource, caseDisplaySource, caseOverlaySource, caseRingSource,
    resolvedCaseRingImageUri, flippedAssetUriMap: availableFlippedAssetUriMap, lineArtInnerClip, isLineArtClipReady, isCaseTemplateReady,
  };
}
