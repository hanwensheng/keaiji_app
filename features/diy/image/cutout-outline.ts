import { readFileBytes } from '@/utils/file-system';

import { decodePngAlpha, type DecodedPngAlpha } from './png-alpha-decoder';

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
const outlineCache = new Map<string, Promise<DiyCutoutOutline | undefined>>();

function getPointKey(x: number, y: number) {
  return `${x}:${y}`;
}

function sampleAlpha(image: DecodedPngAlpha) {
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
  }

  return { width, height, pixels };
}

function addEdge(edges: Edge[], startX: number, startY: number, endX: number, endY: number) {
  edges.push({ startX, startY, endX, endY });
}

function traceOutlinePath(image: DecodedPngAlpha) {
  const { width, height, pixels } = sampleAlpha(image);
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
  }

  const edgesByStart = new Map<string, number[]>();
  edges.forEach((edge, index) => {
    const key = getPointKey(edge.startX, edge.startY);
    const candidates = edgesByStart.get(key);
    if (candidates) {
      candidates.push(index);
    } else {
      edgesByStart.set(key, [index]);
    }
  });

  const consumed = new Uint8Array(edges.length);
  const pathParts: string[] = [];

  for (let startIndex = 0; startIndex < edges.length; startIndex += 1) {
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
    }

    if (points.length < 3) {
      continue;
    }

    // 合并同一直线上的像素边，避免自然抠图生成过长的 SVG path。
    const simplified = points.filter((point, index, allPoints) => {
      if (index === 0 || index === allPoints.length - 1) {
        return true;
      }
      const previous = allPoints[index - 1];
      const next = allPoints[index + 1];
      return !(
        (previous[0] === point[0] && point[0] === next[0]) ||
        (previous[1] === point[1] && point[1] === next[1])
      );
    });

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
    return cached;
  }

  const pending = readCutoutBytes(uri)
    .then((bytes) => {
      const image = decodePngAlpha(bytes);
      return image ? traceOutlinePath(image) : undefined;
    })
    .catch(() => undefined);

  outlineCache.set(uri, pending);
  return pending;
}

export function getDiyCutoutOutlinePathForTest(image: DecodedPngAlpha) {
  return traceOutlinePath(image);
}
