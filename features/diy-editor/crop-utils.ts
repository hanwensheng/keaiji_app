/**
 * 裁剪框矩形。
 */
export type DiyCropRect = {
  /** 左上角 X。 */
  x: number;
  /** 左上角 Y。 */
  y: number;
  /** 宽度。 */
  width: number;
  /** 高度。 */
  height: number;
};

/**
 * 图片显示区域尺寸。
 */
export type DiyCropFrame = {
  /** 区域宽度。 */
  width: number;
  /** 区域高度。 */
  height: number;
};

/**
 * 裁剪拖拽手柄。
 */
export type DiyCropHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

const DIY_CROP_MIN_SIZE = 72;

/**
 * 将数值限制在指定区间。
 */
function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * 生成默认居中的裁剪框。
 * 当指定比例时，会在当前图片显示区内放置一个尽量大的固定比例裁剪框。
 */
export function createCenteredCropRect(frame: DiyCropFrame, aspectRatio: number | null) {
  const maxWidth = frame.width * 0.82;
  const maxHeight = frame.height * 0.82;

  let width = maxWidth;
  let height = maxHeight;

  if (aspectRatio) {
    width = maxWidth;
    height = width / aspectRatio;

    if (height > maxHeight) {
      height = maxHeight;
      width = height * aspectRatio;
    }
  }

  width = clamp(width, DIY_CROP_MIN_SIZE, frame.width);
  height = clamp(height, DIY_CROP_MIN_SIZE, frame.height);

  return {
    x: (frame.width - width) / 2,
    y: (frame.height - height) / 2,
    width,
    height,
  } satisfies DiyCropRect;
}

/**
 * 将裁剪框约束在图片显示区域内。
 */
export function clampCropRect(rect: DiyCropRect, frame: DiyCropFrame) {
  const width = clamp(rect.width, DIY_CROP_MIN_SIZE, frame.width);
  const height = clamp(rect.height, DIY_CROP_MIN_SIZE, frame.height);

  return {
    x: clamp(rect.x, 0, frame.width - width),
    y: clamp(rect.y, 0, frame.height - height),
    width,
    height,
  } satisfies DiyCropRect;
}

/**
 * 保留当前中心点，把裁剪框投影到指定比例上。
 */
export function applyAspectRatioToCropRect(
  rect: DiyCropRect,
  frame: DiyCropFrame,
  aspectRatio: number | null
) {
  if (!aspectRatio) {
    return clampCropRect(rect, frame);
  }

  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const currentArea = rect.width * rect.height;

  let width = Math.sqrt(currentArea * aspectRatio);
  let height = width / aspectRatio;

  if (width > frame.width) {
    width = frame.width;
    height = width / aspectRatio;
  }

  if (height > frame.height) {
    height = frame.height;
    width = height * aspectRatio;
  }

  width = clamp(width, DIY_CROP_MIN_SIZE, frame.width);
  height = clamp(height, DIY_CROP_MIN_SIZE, frame.height);

  return clampCropRect(
    {
      x: centerX - width / 2,
      y: centerY - height / 2,
      width,
      height,
    },
    frame
  );
}

/**
 * 拖动整个裁剪框。
 */
export function moveCropRect(rect: DiyCropRect, frame: DiyCropFrame, dx: number, dy: number) {
  return clampCropRect(
    {
      ...rect,
      x: rect.x + dx,
      y: rect.y + dy,
    },
    frame
  );
}

/**
 * 获取固定比例裁剪时的锚点。
 * 锚点是与当前拖动角相对的固定角。
 */
function getHandleAnchor(rect: DiyCropRect, handle: Exclude<DiyCropHandle, 'move'>) {
  switch (handle) {
    case 'nw':
      return { x: rect.x + rect.width, y: rect.y + rect.height };
    case 'ne':
      return { x: rect.x, y: rect.y + rect.height };
    case 'sw':
      return { x: rect.x + rect.width, y: rect.y };
    case 'se':
      return { x: rect.x, y: rect.y };
  }
}

/**
 * 根据拖动目标与锚点，计算最接近目标点的固定比例尺寸。
 */
function resolveAspectResizeSize(params: {
  handle: Exclude<DiyCropHandle, 'move'>;
  anchorX: number;
  anchorY: number;
  targetX: number;
  targetY: number;
  frame: DiyCropFrame;
  aspectRatio: number;
}) {
  const { handle, anchorX, anchorY, targetX, targetY, frame, aspectRatio } = params;

  const rawWidth = Math.max(DIY_CROP_MIN_SIZE, Math.abs(anchorX - targetX));
  const rawHeight = Math.max(DIY_CROP_MIN_SIZE, Math.abs(anchorY - targetY));

  let maxWidth = frame.width;
  let maxHeight = frame.height;

  if (handle === 'nw') {
    maxWidth = anchorX;
    maxHeight = anchorY;
  } else if (handle === 'ne') {
    maxWidth = frame.width - anchorX;
    maxHeight = anchorY;
  } else if (handle === 'sw') {
    maxWidth = anchorX;
    maxHeight = frame.height - anchorY;
  } else {
    maxWidth = frame.width - anchorX;
    maxHeight = frame.height - anchorY;
  }

  const widthCandidate = clamp(rawWidth, DIY_CROP_MIN_SIZE, maxWidth);
  const heightCandidate = clamp(rawHeight, DIY_CROP_MIN_SIZE, maxHeight);

  let widthFromWidth = widthCandidate;
  let heightFromWidth = widthFromWidth / aspectRatio;

  if (heightFromWidth > maxHeight) {
    heightFromWidth = maxHeight;
    widthFromWidth = heightFromWidth * aspectRatio;
  }

  let heightFromHeight = heightCandidate;
  let widthFromHeight = heightFromHeight * aspectRatio;

  if (widthFromHeight > maxWidth) {
    widthFromHeight = maxWidth;
    heightFromHeight = widthFromHeight / aspectRatio;
  }

  const distanceFromWidth = Math.hypot(widthFromWidth - rawWidth, heightFromWidth - rawHeight);
  const distanceFromHeight = Math.hypot(widthFromHeight - rawWidth, heightFromHeight - rawHeight);

  if (distanceFromWidth <= distanceFromHeight) {
    return {
      width: widthFromWidth,
      height: heightFromWidth,
    };
  }

  return {
    width: widthFromHeight,
    height: heightFromHeight,
  };
}

/**
 * 处理自由裁剪的角拖拽。
 */
function resizeCropRectFree(
  rect: DiyCropRect,
  frame: DiyCropFrame,
  handle: Exclude<DiyCropHandle, 'move'>,
  dx: number,
  dy: number
) {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;

  if (handle === 'nw') {
    const nextX = clamp(rect.x + dx, 0, right - DIY_CROP_MIN_SIZE);
    const nextY = clamp(rect.y + dy, 0, bottom - DIY_CROP_MIN_SIZE);

    return {
      x: nextX,
      y: nextY,
      width: right - nextX,
      height: bottom - nextY,
    } satisfies DiyCropRect;
  }

  if (handle === 'ne') {
    const nextRight = clamp(right + dx, rect.x + DIY_CROP_MIN_SIZE, frame.width);
    const nextY = clamp(rect.y + dy, 0, bottom - DIY_CROP_MIN_SIZE);

    return {
      x: rect.x,
      y: nextY,
      width: nextRight - rect.x,
      height: bottom - nextY,
    } satisfies DiyCropRect;
  }

  if (handle === 'sw') {
    const nextX = clamp(rect.x + dx, 0, right - DIY_CROP_MIN_SIZE);
    const nextBottom = clamp(bottom + dy, rect.y + DIY_CROP_MIN_SIZE, frame.height);

    return {
      x: nextX,
      y: rect.y,
      width: right - nextX,
      height: nextBottom - rect.y,
    } satisfies DiyCropRect;
  }

  const nextRight = clamp(right + dx, rect.x + DIY_CROP_MIN_SIZE, frame.width);
  const nextBottom = clamp(bottom + dy, rect.y + DIY_CROP_MIN_SIZE, frame.height);

  return {
    x: rect.x,
    y: rect.y,
    width: nextRight - rect.x,
    height: nextBottom - rect.y,
  } satisfies DiyCropRect;
}

/**
 * 处理固定比例裁剪的角拖拽。
 */
function resizeCropRectWithAspect(
  rect: DiyCropRect,
  frame: DiyCropFrame,
  handle: Exclude<DiyCropHandle, 'move'>,
  dx: number,
  dy: number,
  aspectRatio: number
) {
  const anchor = getHandleAnchor(rect, handle);
  const currentCorner = {
    x: handle === 'nw' || handle === 'sw' ? rect.x : rect.x + rect.width,
    y: handle === 'nw' || handle === 'ne' ? rect.y : rect.y + rect.height,
  };
  const targetX = currentCorner.x + dx;
  const targetY = currentCorner.y + dy;
  const size = resolveAspectResizeSize({
    handle,
    anchorX: anchor.x,
    anchorY: anchor.y,
    targetX,
    targetY,
    frame,
    aspectRatio,
  });

  if (handle === 'nw') {
    return {
      x: anchor.x - size.width,
      y: anchor.y - size.height,
      width: size.width,
      height: size.height,
    } satisfies DiyCropRect;
  }

  if (handle === 'ne') {
    return {
      x: anchor.x,
      y: anchor.y - size.height,
      width: size.width,
      height: size.height,
    } satisfies DiyCropRect;
  }

  if (handle === 'sw') {
    return {
      x: anchor.x - size.width,
      y: anchor.y,
      width: size.width,
      height: size.height,
    } satisfies DiyCropRect;
  }

  return {
    x: anchor.x,
    y: anchor.y,
    width: size.width,
    height: size.height,
  } satisfies DiyCropRect;
}

/**
 * 按拖拽手柄调整裁剪框。
 */
export function resizeCropRect(params: {
  rect: DiyCropRect;
  frame: DiyCropFrame;
  handle: Exclude<DiyCropHandle, 'move'>;
  dx: number;
  dy: number;
  aspectRatio: number | null;
}) {
  const { rect, frame, handle, dx, dy, aspectRatio } = params;

  const nextRect = aspectRatio
    ? resizeCropRectWithAspect(rect, frame, handle, dx, dy, aspectRatio)
    : resizeCropRectFree(rect, frame, handle, dx, dy);

  return clampCropRect(nextRect, frame);
}

/**
 * 将显示区域中的裁剪框换算为原图坐标。
 */
export function mapCropRectToImage(params: {
  rect: DiyCropRect;
  display: DiyCropFrame;
  sourceWidth: number;
  sourceHeight: number;
}) {
  const scaleX = params.sourceWidth / params.display.width;
  const scaleY = params.sourceHeight / params.display.height;

  return {
    originX: Math.round(params.rect.x * scaleX),
    originY: Math.round(params.rect.y * scaleY),
    width: Math.max(1, Math.round(params.rect.width * scaleX)),
    height: Math.max(1, Math.round(params.rect.height * scaleY)),
  };
}
