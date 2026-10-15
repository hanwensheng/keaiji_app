import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { debugLog } from '@/api';
import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import { loadDiyDraft, saveDiyDraft } from '@/features/diy/draft';
import type { DiyDraft } from '@/features/diy/document/types';

import {
  FACTORY_KNIFE_BG_IMAGE_ASSET,
  FACTORY_KNIFE_FG_RING_IMAGE_ASSET,
  FACTORY_KNIFE_PRINT_HEIGHT,
  FACTORY_KNIFE_PRINT_WIDTH,
} from './constants';
import { resolveLineArtPixelSize } from './line-art-size';
import { composeFactoryPngNative, isFactoryCompositeNativeAvailable } from './native';
import type { FactoryCompositeJobState } from './types';

export type { FactoryCompositeJobState, FactoryCompositeStatus } from './types';

/**
 * 同一草稿的并发合成去重(单飞)。
 * 注意:这里不做任何"已完成结果"的复用——合成图被视为一次性产物,
 * 每次下单前都强制重新合成,杜绝"改了设计/规格却上传上次合成旧图"。
 */
const inFlightJobs = new Map<string, Promise<FactoryCompositeJobState>>();

function describeUri(uri?: string) {
  if (!uri) {
    return { exists: false };
  }

  return {
    exists: true,
    scheme: uri.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/)?.[1] ?? 'path',
    length: uri.length,
    preview: uri.length > 160 ? `${uri.slice(0, 160)}...` : uri,
  };
}

async function updateDraftFactoryCompositeState(
  draftId: string,
  patch: {
    factoryCompositeImg1Uri?: string;
    factoryCompositeImg2Uri?: string;
    factoryCompositeStatus: DiyDraft['exports']['factoryCompositeStatus'];
    factoryCompositeGeneratedAt?: string;
    factoryCompositeError?: string;
  }
) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  const nextDraft: DiyDraft = {
    ...draft,
    // 合成结果只更新 exports，保留同一文档中的预览、印刷图和其他输出。
    exports: { ...draft.exports, ...patch, factoryCompositeError: patch.factoryCompositeError },
    updatedAt: new Date().toISOString(),
  };

  return saveDiyDraft(nextDraft);
}

async function resolveLocalKnifeAssetUri(imageModule: number) {
  const asset = Asset.fromModule(imageModule);
  await asset.downloadAsync();

  if (!asset.localUri && !asset.uri) {
    throw new Error('定位图资源加载失败。');
  }

  return asset.localUri ?? asset.uri;
}

/**
 * 单层工艺前景图=纯定位图(不合成,直接复用定位图本身上传)。
 * 远端定位图缺失时的本地兜底资源:带磁环 → knife2(带磁环定位图),
 * 否则 knife1(正常定位图);与合成链路 resolveKnifeImageUri 兜底口径一致。
 * 返回本地文件 URI(bundled asset 落地),供上传链路直接使用。
 */
export async function resolveKnifeFallbackAssetUri(useRing: boolean) {
  return resolveLocalKnifeAssetUri(useRing ? FACTORY_KNIFE_FG_RING_IMAGE_ASSET : FACTORY_KNIFE_BG_IMAGE_ASSET);
}

/**
 * 解析合成用定位图地址。定位图走机型接口下发(draft.product.caseKnifeImageUri /
 * caseKnifeRingImageUri,远端字段 modelCutterImg / modelCutterRingImg):
 * 远程 URL → 缓存为本地文件 → 原生模块用本地文件合成;接口缺失或下载失败时
 * 回退本地兜底资源(knife1/knife2),不阻断下单。
 */
async function resolveKnifeImageUri(draft: DiyDraft, layer: 'background' | 'foreground', hasRing: boolean) {
  const useRing = layer === 'foreground' && hasRing;
  const remoteUri = useRing ? draft.product.caseKnifeRingImageUri : draft.product.caseKnifeImageUri;

  if (remoteUri) {
    try {
      const cachedUri = await resolveCachedDeviceAssetUri(remoteUri);

      // 下载失败时 resolveCachedDeviceAssetUri 会回退返回远程地址,
      // 原生模块无法解码 http 远程图,此时降级本地兜底资源。
      if (cachedUri && !/^https?:\/\//i.test(cachedUri)) {
        return cachedUri;
      }

      debugLog(
        'factory-composite',
        'knife cache resolve returned remote uri, fallback to local asset',
        { layer, hasRing, remoteUri: describeUri(remoteUri) },
        'warn'
      );
    } catch (error) {
      debugLog(
        'factory-composite',
        'knife cache resolve failed, fallback to local asset',
        { layer, hasRing, remoteUri: describeUri(remoteUri), error },
        'warn'
      );
    }
  }

  return resolveLocalKnifeAssetUri(
    useRing ? FACTORY_KNIFE_FG_RING_IMAGE_ASSET : FACTORY_KNIFE_BG_IMAGE_ASSET
  );
}

function createOutputUri(draftId: string, suffix: string) {
  const safeDraftId = draftId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const file = new File(Paths.cache, 'factory-composite', `${safeDraftId}-${suffix}.png`);
  const parent = file.parentDirectory;

  if (parent && !parent.exists) {
    parent.create({ intermediates: true, idempotent: true });
  }

  return file.uri;
}

function resolveRequiredDesignImages(draft: DiyDraft) {
  const craftMode = draft.product.craftMode === 'dual' ? 'dual' : 'single';
  const printImg1Uri = draft.exports.printImg1Uri ?? draft.summary.printImg1Uri;

  if (!printImg1Uri) {
    throw new Error('未找到有效的设计图，请返回 DIY 编辑器重新提交制作。');
  }

  if (craftMode === 'dual' && !(draft.exports.printImg2Uri ?? draft.summary.printImg2Uri)) {
    throw new Error('双层工艺需要同时生成背景图和前景图，请返回 DIY 编辑器重新提交制作。');
  }

  return {
    craftMode,
    printImg1Uri,
    printImg2Uri: craftMode === 'dual' ? draft.exports.printImg2Uri ?? draft.summary.printImg2Uri : undefined,
  };
}

/**
 * 是否选择"带磁环"。与下单端 `resolveIsRingFromDraft` 的磁环判定口径保持一致:
 * 以材料规格 key `mag-safe` 为准,避免合成选图与订单 isRing 产生歧义。
 */
function hasRingSelection(draft: DiyDraft) {
  return (draft.product.materialVariantKey ?? '').toLowerCase() === 'mag-safe';
}

/**
 * 执行一次全新的合成。不复用任何历史合成结果:
 * 草稿上持久化的 factoryComposite* 字段只作为"最近一次合成产物记录"
 * 供上传链路读取,绝不作为"跳过本次合成"的依据。
 */
async function runFactoryCompositeJob(draftId: string): Promise<FactoryCompositeJobState> {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return {
      status: 'failed',
      error: '未找到当前设计草稿，请返回重新提交制作。',
    };
  }

  await updateDraftFactoryCompositeState(draftId, {
    factoryCompositeStatus: 'generating',
    factoryCompositeError: undefined,
  });

  try {
    if (!isFactoryCompositeNativeAvailable()) {
      // web / Expo Go 等无原生合成能力的环境直接放行,由上传链路回退到设计图本身。
      // 同时清掉草稿上可能残留的历史合成产物,避免降级环境误传旧合成图。
      debugLog(
        'factory-composite',
        'native compose unavailable, fallback to design image',
        {
          draftId,
          platform: Platform.OS,
          designImageUri: describeUri(draft.exports.printImg1Uri ?? draft.summary.printImg1Uri),
        },
        'warn'
      );
      await updateDraftFactoryCompositeState(draftId, {
        factoryCompositeStatus: 'idle',
        factoryCompositeImg1Uri: undefined,
        factoryCompositeImg2Uri: undefined,
        factoryCompositeError: undefined,
      });
      return {
        status: 'ready',
        uri: draft.exports.printImg1Uri ?? draft.summary.printImg1Uri,
      };
    }

    const { craftMode, printImg1Uri, printImg2Uri } = resolveRequiredDesignImages(draft);
    // 线稿区像素尺寸(定位图包含四周边距,设计图层只应覆盖线稿区)。
    // 导出画布按该尺寸渲染,但 iOS 的 view-shot 会把输出再乘设备像素密度
    // (宽度/高度语义是"点"),导致 iOS 设计图尺寸是线稿像素的密度倍;合成前
    // 必须把目标尺寸传给原生层,让设计图层缩放到正确的线稿区,否则 iOS 上
    // 居中坐标被钳制到 0、内容反向放大错位(Android 的 view-shot 会精确缩放,
    // 无此问题)。
    const lineArtSize = await resolveLineArtPixelSize(draft.product.caseLineImageUri);

    // 定位图选择:背景层恒用正常定位图;前景层仅在"带磁环"时用带磁环定位图,
    // 否则统一正常定位图。输出为定位图整图(2367×5000,已含底部白块)。
    const hasRing = hasRingSelection(draft);

    /**
     * 逐层合成。设计图相对打印区(FACTORY_KNIFE_PRINT_WIDTH×HEIGHT,不含底部白块)
     * 水平垂直居中;画布尺寸 = 定位图整图(2367×5000,含底白块),无需前端手动建画布。
     * 叠放顺序统一"定位图在下、设计图在上"(背景/前景一致,带磁环时磁环也被设计图覆盖)。
     */
    const composeLayer = async (
      designImageUri: string,
      suffix: string,
      layer: 'background' | 'foreground'
    ) => {
      const outputUri = createOutputUri(draftId, suffix);
      const knifeImageUri = await resolveKnifeImageUri(draft, layer, hasRing);
      debugLog('factory-composite', 'compose start', {
        draftId,
        craftMode,
        hasRing,
        designImageUri: describeUri(designImageUri),
        knifeImageUri: describeUri(knifeImageUri),
        outputUri: describeUri(outputUri),
        lineArtSize,
      });
      const result = await composeFactoryPngNative({
        designImageUri,
        knifeImageUri,
        outputUri,
        targetWidth: lineArtSize?.width,
        targetHeight: lineArtSize?.height,
        centerWidth: FACTORY_KNIFE_PRINT_WIDTH,
        centerHeight: FACTORY_KNIFE_PRINT_HEIGHT,
      });
      debugLog('factory-composite', 'compose success', {
        draftId,
        suffix,
        width: result.width,
        height: result.height,
      });
      return result.uri;
    };

    const img1Uri = await composeLayer(printImg1Uri, '1', 'background');
    const img2Uri =
      craftMode === 'dual' && printImg2Uri
        ? await composeLayer(printImg2Uri, '2', 'foreground')
        : undefined;

    await updateDraftFactoryCompositeState(draftId, {
      factoryCompositeImg1Uri: img1Uri,
      factoryCompositeImg2Uri: img2Uri,
      factoryCompositeStatus: 'ready',
      factoryCompositeGeneratedAt: new Date().toISOString(),
      factoryCompositeError: undefined,
    });

    return {
      status: 'ready',
      uri: img1Uri,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '工厂图合成失败。';
    debugLog('factory-composite', 'generation failed', {
      draftId,
      message,
      error,
    }, 'error');

    await updateDraftFactoryCompositeState(draftId, {
      factoryCompositeStatus: 'failed',
      factoryCompositeError: message,
    });

    return {
      status: 'failed',
      error: message,
    };
  }
}

/**
 * 下单前的合成保证:每次调用都执行一次全新的合成(仅并发去重)。
 * 上传给后端的印刷图必须来自"这一次"合成,不允许复用任何历史结果。
 */
export async function ensureFactoryCompositeForDraft(draftId: string) {
  const existingJob = inFlightJobs.get(draftId);

  if (existingJob) {
    return existingJob;
  }

  const job = runFactoryCompositeJob(draftId).finally(() => {
    inFlightJobs.delete(draftId);
  });

  inFlightJobs.set(draftId, job);
  return job;
}
