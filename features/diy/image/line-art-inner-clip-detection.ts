import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '../document/constants';
import type { DecodedPngAlpha } from './png-alpha-decoder';
import { runCooperativeTask } from './cooperative-task';

export type DiyLineArtInnerClip = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  /** 线稿最外侧轮廓的实心路径，供主图与越界预览共用；不包含镜头内线。 */
  silhouettePath?: string;
};

const ALPHA_THRESHOLD_RATIO = 0.12;
const SIDE_SCAN_START_RATIO = 0.34;
const SIDE_SCAN_END_RATIO = 0.72;
const SIDE_SEARCH_ZONE_RATIO = 0.22;
const CENTER_SCAN_START_RATIO = 0.38;
const CENTER_SCAN_END_RATIO = 0.62;

type PixelRun = { start: number; end: number };

function median(values: number[]) {
  if (values.length === 0) {
    return undefined;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function getAlphaReader(image: DecodedPngAlpha) {
  const threshold = 255 * ALPHA_THRESHOLD_RATIO;
  return (x: number, y: number) => image.alpha[y * image.width + x] >= threshold;
}

function getOuterRuns(length: number, isOpaque: (index: number) => boolean): PixelRun[] {
  // 只消费最外侧两段；从两端查找，跳过壳内透明区和镜头内线。
  let start = 0;
  while (start < length && !isOpaque(start)) start++;
  if (start === length) return [];
  let end = start;
  while (end + 1 < length && isOpaque(end + 1)) end++;
  let lastEnd = length - 1;
  while (lastEnd > end && !isOpaque(lastEnd)) lastEnd--;
  if (lastEnd === end) return [{ start, end }];
  let lastStart = lastEnd;
  while (lastStart > end + 1 && isOpaque(lastStart - 1)) lastStart--;
  return [{ start, end }, { start: lastStart, end: lastEnd }];
}

function* detectClipSteps(image: DecodedPngAlpha): Generator<void, DiyLineArtInnerClip | undefined, void> {
  const { width, height } = image;

  if (width < 16 || height < 16) {
    return undefined;
  }

  const isOpaque = getAlphaReader(image);
  const leftInnerByRow = new Array<number | undefined>(height);
  const rightInnerByRow = new Array<number | undefined>(height);
  const sideZone = width * SIDE_SEARCH_ZONE_RATIO;
  const leftEdge: [number, number][] = [];
  const rightEdge: [number, number][] = [];
  const coordinate = (value: number) => Number(value.toFixed(3));
  const scaleX = DIY_CANVAS_WIDTH / width;
  const scaleY = DIY_CANVAS_HEIGHT / height;
  const appendEdge = (edge: [number, number][], x: number, top: number, bottom: number) => {
    // 直边只保留两端，避免每行都向原生 SVG 发送重复共线点。
    if (edge.length >= 2 && edge[edge.length - 2][0] === x && edge[edge.length - 1][0] === x) {
      edge[edge.length - 1][1] = bottom;
    } else {
      edge.push([x, top], [x, bottom]);
    }
  };

  for (let y = 0; y < height; y += 1) {
    yield;
    const runs = getOuterRuns(width, (x) => isOpaque(x, y));
    // 按行填满外轮廓，不把透明线稿本身当 Alpha 蒙版（否则只剩线条）。
    // 每行保留上下边界，避免斜边和圆角因连接采样中心向内收缩。
    if (runs.length) {
      const left = coordinate(runs[0].start * scaleX);
      const right = coordinate((runs[runs.length - 1].end + 1) * scaleX);
      const top = coordinate(y * scaleY);
      const bottom = coordinate((y + 1) * scaleY);
      appendEdge(leftEdge, left, top, bottom);
      appendEdge(rightEdge, right, top, bottom);
    }
    const leftRun = runs.find((run) => run.start < sideZone);
    const rightRun = [...runs].reverse().find((run) => run.end > width - 1 - sideZone);

    if (leftRun) {
      leftInnerByRow[y] = leftRun.end + 1;
    }
    if (rightRun) {
      rightInnerByRow[y] = rightRun.start - 1;
    }
  }

  const straightStartY = Math.round(height * SIDE_SCAN_START_RATIO);
  const straightEndY = Math.round(height * SIDE_SCAN_END_RATIO);
  const leftInner = median(
    leftInnerByRow
      .slice(straightStartY, straightEndY)
      .filter((value): value is number => value !== undefined)
  );
  const rightInner = median(
    rightInnerByRow
      .slice(straightStartY, straightEndY)
      .filter((value): value is number => value !== undefined)
  );

  const topInnerCandidates: number[] = [];
  const bottomInnerCandidates: number[] = [];
  const centerStartX = Math.round(width * CENTER_SCAN_START_RATIO);
  const centerEndX = Math.round(width * CENTER_SCAN_END_RATIO);

  for (let x = centerStartX; x < centerEndX; x += 1) {
    yield;
    const runs = getOuterRuns(height, (y) => isOpaque(x, y));
    const topRun = runs.find((run) => run.start < height * 0.2);
    const bottomRun = [...runs].reverse().find((run) => run.end > height * 0.8);

    if (topRun) {
      topInnerCandidates.push(topRun.end + 1);
    }
    if (bottomRun) {
      bottomInnerCandidates.push(bottomRun.start - 1);
    }
  }

  const topInner = median(topInnerCandidates);
  const bottomInner = median(bottomInnerCandidates);

  if (
    leftInner === undefined ||
    rightInner === undefined ||
    topInner === undefined ||
    bottomInner === undefined ||
    rightInner <= leftInner ||
    bottomInner <= topInner
  ) {
    return undefined;
  }

  const radiusCandidates: number[] = [];
  const maxReasonableRadius = Math.min(width, height) * 0.32;

  for (let y = straightEndY; y <= bottomInner; y += 1) {
    const currentLeft = leftInnerByRow[y];
    const currentRight = rightInnerByRow[y];
    const distanceFromBottom = bottomInner - y;

    if (currentLeft !== undefined) {
      const distanceFromLeft = currentLeft - leftInner;
      if (distanceFromLeft > 0.5 && distanceFromBottom > 0.5) {
        const radius =
          distanceFromLeft +
          distanceFromBottom +
          Math.sqrt(2 * distanceFromLeft * distanceFromBottom);
        if (radius <= maxReasonableRadius) {
          radiusCandidates.push(radius);
        }
      }
    }

    if (currentRight !== undefined) {
      const distanceFromRight = rightInner - currentRight;
      if (distanceFromRight > 0.5 && distanceFromBottom > 0.5) {
        const radius =
          distanceFromRight +
          distanceFromBottom +
          Math.sqrt(2 * distanceFromRight * distanceFromBottom);
        if (radius <= maxReasonableRadius) {
          radiusCandidates.push(radius);
        }
      }
    }
  }

  const detectedRadius = median(radiusCandidates);

  if (detectedRadius === undefined) {
    return undefined;
  }

  const x = leftInner * scaleX;
  const y = topInner * scaleY;
  const clipWidth = (rightInner - leftInner + 1) * scaleX;
  const clipHeight = (bottomInner - topInner + 1) * scaleY;
  const radius = Math.min(
    detectedRadius * Math.min(scaleX, scaleY),
    clipWidth / 2,
    clipHeight / 2
  );

  return {
    x,
    y,
    width: clipWidth,
    height: clipHeight,
    radius,
    silhouettePath: `M${[...leftEdge, ...rightEdge.reverse()].map(point => point.join(' ')).join('L')}Z`,
  };
}

export function detectDiyLineArtInnerClip(image: DecodedPngAlpha): DiyLineArtInnerClip | undefined {
  const task = detectClipSteps(image);
  for (;;) {
    const next = task.next();
    if (next.done) return next.value;
  }
}

/** 保持原几何算法与精度，仅拆分扫描任务以释放触摸队列。 */
export function detectDiyLineArtInnerClipAsync(image: DecodedPngAlpha) {
  return runCooperativeTask(detectClipSteps(image));
}
