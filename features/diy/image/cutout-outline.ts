import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { IS_WEB, readFileBytes, readFileHeaderBytes } from '@/utils/file-system';
import { debugLog } from '@/api';

import { decodePngAlphaAsync, type DecodedPngAlpha } from './png-alpha-decoder';
import { runCooperativeTask } from './cooperative-task';
import { adoptDiyCanvasVariantFile, resolveDiyCanvasImageSize, resolveDiyCanvasVariant, retainDiyCanvasVariants } from './canvas-variant-cache';

export type DiyCutoutOutline = {
  width: number;
  height: number;
  path: string;
};

type Edge = {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
};

// 低 alpha 的抗锯齿边缘仍属于主体；阈值过高会让描边出现断点。
const ALPHA_THRESHOLD = 16;
// 路径只服务于屏幕/导出描边，限制采样以避免超大抠图阻塞 JS 线程。
const MAX_OUTLINE_DIMENSION = 512;
const outlineCache = new Map<string, { pending: Promise<DiyCutoutOutline | undefined>; outline?: DiyCutoutOutline }>();

/** 仅复用解析数据；新建图片节点仍须独立等待原生 onLoad。 */
export function getCachedDiyCutoutOutline(uri?: string) {
  return uri ? outlineCache.get(uri)?.outline : undefined;
}

function getPointKey(x: number, y: number) {
  return `${x}:${y}`;
}

function* sampleAlpha(image: DecodedPngAlpha): Generator<void, { width: number; height: number; pixels: Uint8Array }, void> {
  // 使用等比中心采样，保证轮廓坐标与原图的 contain/cover 映射一致。
  const scale = Math.min(1, MAX_OUTLINE_DIMENSION / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const pixels = new Uint8Array(width * height);

  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(image.height - 1, Math.floor(((y + 0.5) * image.height) / height));
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(image.width - 1, Math.floor(((x + 0.5) * image.width) / width));
      pixels[y * width + x] = image.alpha[sourceY * image.width + sourceX] >= ALPHA_THRESHOLD ? 1 : 0;
    }
    yield;
  }

  return { width, height, pixels };
}

function addEdge(edges: Edge[], startX: number, startY: number, endX: number, endY: number) {
  edges.push({ startX, startY, endX, endY });
}

function* traceOutlinePath(image: DecodedPngAlpha): Generator<void, DiyCutoutOutline, void> {
  const { width, height, pixels } = yield* sampleAlpha(image);
  const edges: Edge[] = [];
  const isOpaque = (x: number, y: number) =>
    x >= 0 && x < width && y >= 0 && y < height && pixels[y * width + x] === 1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isOpaque(x, y)) {
        continue;
      }

      // 仅记录不透明像素与透明邻居之间的边，内部共享边不参与描边。
      if (!isOpaque(x, y - 1)) addEdge(edges, x, y, x + 1, y);
      if (!isOpaque(x + 1, y)) addEdge(edges, x + 1, y, x + 1, y + 1);
      if (!isOpaque(x, y + 1)) addEdge(edges, x + 1, y + 1, x, y + 1);
      if (!isOpaque(x - 1, y)) addEdge(edges, x, y + 1, x, y);
    }
    yield;
  }

  const edgesByStart = new Map<string, number[]>();
  for (let index = 0; index < edges.length; index += 1) {
    const edge = edges[index];
    const key = getPointKey(edge.startX, edge.startY);
    const candidates = edgesByStart.get(key);
    if (candidates) {
      candidates.push(index);
    } else {
      edgesByStart.set(key, [index]);
    }
    if (index % 1024 === 0) yield;
  }

  const consumed = new Uint8Array(edges.length);
  const pathParts: string[] = [];

  for (let startIndex = 0; startIndex < edges.length; startIndex += 1) {
    if (startIndex % 1024 === 0) yield;
    if (consumed[startIndex]) {
      continue;
    }

    const start = edges[startIndex];
    const points: Array<[number, number]> = [[start.startX, start.startY]];
    let edgeIndex = startIndex;

    while (!consumed[edgeIndex]) {
      const edge = edges[edgeIndex];
      consumed[edgeIndex] = 1;
      points.push([edge.endX, edge.endY]);

      const candidates = edgesByStart.get(getPointKey(edge.endX, edge.endY)) ?? [];
      const nextIndex = candidates.find((candidate) => !consumed[candidate]);
      if (nextIndex === undefined) {
        break;
      }
      edgeIndex = nextIndex;
      if (points.length % 1024 === 0) yield;
    }

    if (points.length < 3) {
      continue;
    }

    // 合并同一直线上的像素边，避免自然抠图生成过长的 SVG path。
    const simplified: Array<[number, number]> = [];
    for (let index = 0; index < points.length; index += 1) {
      if (index % 1024 === 0) yield;
      const point = points[index];
      if (index === 0 || index === points.length - 1) {
        simplified.push(point);
        continue;
      }
      const previous = points[index - 1];
      const next = points[index + 1];
      if (!(
        (previous[0] === point[0] && point[0] === next[0]) ||
        (previous[1] === point[1] && point[1] === next[1])
      )) simplified.push(point);
    }

    pathParts.push(
      `M${simplified[0][0]} ${simplified[0][1]}${simplified
        .slice(1)
        .map(([x, y]) => `L${x} ${y}`)
        .join('')}Z`,
    );
  }

  return { width, height, path: pathParts.join('') };
}

async function readCutoutBytes(uri: string) {
  if (/^(https?:)?\/\//i.test(uri)) {
    const response = await fetch(uri);
    if (!response.ok) {
      throw new Error(`cutout request failed: ${response.status}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  return readFileBytes(uri);
}

/** 轮廓本来就只采样到 512px；先原生缩图，避免 JS 还原整张原图的 RGBA。
 * 只缩描边输入，不改变图片/印刷原图。失败回退既有解析，非 PNG 保留原有失败语义。 */
async function readBoundedCutoutBytes(uri: string) {
  // 本地 PNG 只读签名，避免为格式检测先把高清原图整体搬进 JS。
  // 远端/Web/不支持定长读取的 URI 沿用单次完整读取，失败也可复用原字节。
  let original: Uint8Array | undefined;
  const header = !IS_WEB && !/^(https?:)?\/\//i.test(uri) ? await readFileHeaderBytes(uri, 8) : null;
  const signature = header ?? (original = await readCutoutBytes(uri));
  if (IS_WEB || ![137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => signature[index] === value)) {
    return original ?? readCutoutBytes(uri);
  }
  try {
    const startedAt = Date.now();
    const { width, height } = await resolveDiyCanvasImageSize(uri);
    const scale = Math.min(1, MAX_OUTLINE_DIMENSION / Math.max(width, height));
    if (scale === 1) return original ?? readCutoutBytes(uri);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const boundedUri = await resolveDiyCanvasVariant(`outline:${uri}`, uri, async () => {
      const result = await manipulateAsync(uri, [{ resize: { width: targetWidth, height: targetHeight } }],
        { compress: 1, format: SaveFormat.PNG });
      return adoptDiyCanvasVariantFile(result.uri);
    });
    const bytes = await readCutoutBytes(boundedUri);
    debugLog('DIY画布', '抠图描边缩图完成', {
      durationMs: Date.now() - startedAt, width: targetWidth, height: targetHeight, byteLength: bytes.byteLength,
    });
    return bytes;
  } catch {
    return original ?? readCutoutBytes(uri);
  }
}

/**
 * 为抠图 PNG 的所有 alpha 边界生成受限尺寸的 SVG 路径。
 * 失败结果同样缓存：不可解析素材保持原图，不再回退到复制图层的伪描边。
 */
export function resolveDiyCutoutOutline(uri?: string) {
  if (!uri) {
    return Promise.resolve(undefined);
  }

  const cached = outlineCache.get(uri);
  if (cached) {
    return cached.pending;
  }

  // 解析尚未结束时持有缩图文件，避免隐藏/可见画布切换清理正在读取的派生输入。
  const releaseVariants = retainDiyCanvasVariants();
  const pending = readBoundedCutoutBytes(uri)
    .then(async (bytes) => {
      const decodeStartedAt = Date.now();
      const image = await decodePngAlphaAsync(bytes, (stage, durationMs) => {
        debugLog('DIY画布', `抠图 ${stage}完成`, { durationMs });
      });
      debugLog('DIY画布', '抠图 Alpha 解码完成', {
        durationMs: Date.now() - decodeStartedAt, byteLength: bytes.byteLength,
        width: image?.width, height: image?.height,
      });
      if (!image) return undefined;
      const traceStartedAt = Date.now();
      const outline = await runCooperativeTask(traceOutlinePath(image));
      debugLog('DIY画布', '抠图轮廓扫描完成', { durationMs: Date.now() - traceStartedAt });
      return outline;
    })
    .catch(() => undefined)
    .finally(releaseVariants);

  const entry: { pending: Promise<DiyCutoutOutline | undefined>; outline?: DiyCutoutOutline } = {
    pending: pending.then(outline => { entry.outline = outline; return outline; }),
  };
  outlineCache.set(uri, entry);
  return entry.pending;
}

export function getDiyCutoutOutlinePathForTest(image: DecodedPngAlpha) {
  const task = traceOutlinePath(image);
  for (;;) {
    const next = task.next();
    if (next.done) return next.value;
  }
}
