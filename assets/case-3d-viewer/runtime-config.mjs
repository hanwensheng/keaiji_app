/**
 * 3D Viewer Runtime 的集中调试配置。
 *
 * 该文件只描述 Three.js/WebGL 内部参数，不包含业务数据。修改后必须执行：
 * `npm run viewer:build`、`npm run viewer:test`，并在目标 Android/iOS 设备验证。
 * 清晰度档位中的 textureMaxSidePx 还必须与
 * `features/case-3d/config.ts` 的 CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY 保持一致。
 */

/** RN Host 与 WebView Runtime 共用的全局默认画质；页面显式传值时优先使用页面值。 */
export const DEFAULT_RENDER_QUALITY = 'high';

/**
 * 是否在用户拖动模型时临时降低 WebGL 画布像素密度。
 * 默认关闭，保证操作中与静止时清晰度一致；目标低端设备需要优先保证帧率时再显式开启。
 */
export const INTERACTION_QUALITY_REDUCTION_ENABLED = false;

/**
 * 清晰度与性能档位。
 *
 * - pixelRatio：WebGL 画布像素密度，Runtime 只按 QUALITY_TUNING_LIMITS 限制，不再按设备 DPR 静默降级。
 * - textureMaxSidePx：Runtime 派生 CanvasTexture 的最长边上限。
 * - textureAnisotropy：改善倾斜视角纹理清晰度，最终不超过 GPU 能力。
 * - antialias：只在 custom/high 开启，避免低档位增加持续 GPU 压力。
 */
export const RENDER_QUALITY_CONFIG = Object.freeze({
  /**
   * 旧查看器高清兼容档，等级高于默认档 high：2048px 纹理 + 8 倍各向异性，交互期间保持 2x。
   * 仅用于截图检查等需要最高清晰度的场景，启用前必须验证内存与帧率。
   */
  custom: Object.freeze({
    pixelRatio: 2,
    textureMaxSidePx: 2048,
    textureAnisotropy: 8,
    antialias: true,
    interactionPixelRatio: 2,
  }),
  high: Object.freeze({
    pixelRatio: 2,
    textureMaxSidePx: 1536,
    textureAnisotropy: 1,
    antialias: true,
  }),
  balanced: Object.freeze({
    pixelRatio: 1.5,
    textureMaxSidePx: 1536,
    textureAnisotropy: 4,
    antialias: false,
  }),
  performance: Object.freeze({
    pixelRatio: 1,
    textureMaxSidePx: 1024,
    textureAnisotropy: 2,
    antialias: false,
  }),
  low: Object.freeze({
    pixelRatio: 1,
    textureMaxSidePx: 1024,
    textureAnisotropy: 1,
    antialias: false,
  }),
});

/**
 * 当前工程允许的清晰度调参边界。
 * recommendedMin 是产品预览建议下限；hardMin 只用于极端低端机降级。
 * hardMax 是当前 Android 稳定性边界，不应仅因设备支持更大纹理就继续上调。
 */
export const QUALITY_TUNING_LIMITS = Object.freeze({
  pixelRatio: Object.freeze({ hardMin: 0.75, recommendedMin: 1, hardMax: 2 }),
  textureMaxSidePx: Object.freeze({ hardMin: 512, recommendedMin: 1024, hardMax: 2048 }),
  textureAnisotropy: Object.freeze({ hardMin: 1, recommendedMax: 8 }),
});

/** 相机取景参数；fitScale 越大，模型在屏幕中越小。 */
export const CAMERA_CONFIG = Object.freeze({
  fov: 32,
  initialNear: 0.01,
  initialFar: 1000,
  depthFitMultiplier: 1.8,
  blackModeFitScale: 1.18,
  defaultFitScale: 1.04,
  defaultDistanceMultiplier: 1.08,
  nearDistanceDivisor: 100,
  farDistanceMultiplier: 100,
  minFar: 100,
  minControlDistanceRatio: 0.36,
  maxControlDistanceRatio: 4,
});

/**
 * 手势控制参数。
 * rotateSpeed 建议保持 0.8~1.6；dampingFactor 建议保持 0.05~0.12。
 * 开启 INTERACTION_QUALITY_REDUCTION_ENABLED 后，交互期间默认固定 1 倍像素密度，
 * 松手后恢复所选画质档；custom 使用档位内覆盖值。
 */
export const CONTROL_CONFIG = Object.freeze({
  dampingFactor: 0.08,
  rotateSpeed: 1.45,
  minPolarAngle: Math.PI / 4,
  maxPolarAngle: (Math.PI * 3) / 4,
  minAzimuthAngle: -Math.PI / 2,
  maxAzimuthAngle: Math.PI / 2,
  interactionPixelRatio: 1,
  doublePressIntervalMs: 320,
});

/** 首次加载后的左右查看提示；约 30 FPS，全程保持所选画质。 */
export const READY_HINT_CONFIG = Object.freeze({
  durationMs: 1000,
  amplitudeRadians: Math.PI / 24,
  frameIntervalMs: 34,
});

/** 首帧在真正提交给 WebGL 后才允许 Host 移除加载遮罩。 */
export const STARTUP_CONFIG = Object.freeze({
  progressivePixelRatio: 1,
  qualityUpgradeDelayMs: 120,
  stableFrameCount: 2,
  /**
   * 单帧 rAF 等待的上限，单位毫秒。
   *
   * WebView 进入后台或页面失焦时 rAF 会被节流甚至完全暂停；没有该上限时稳定帧等待
   * 会一直挂起，model-loaded 无法上报，用户只能等到 Host 侧 30s 看门狗落 failed。
   * 取值需明显大于一帧正常耗时（60FPS 约 16.7ms），同时远小于看门狗，避免正常帧被误判。
   */
  stableFrameTimeoutMs: 250,
});

/** 网格只作为空间参照，不参与模型尺寸和相机距离计算。 */
export const GRID_CONFIG = Object.freeze({
  baseSize: 12,
  divisions: 32,
  modelSizeMultiplier: 5.2,
  floorGapRatio: 0.015,
  centerColor: 0x555555,
  lineColor: 0x222222,
});

/**
 * 场景灯光参数。用户 DIY 图片使用 MeshBasicMaterial，不受灯光影响；
 * 以下灯光只影响模型原有的 PBR/Standard 材质。
 */
export const LIGHT_CONFIG = Object.freeze({
  mapped: Object.freeze({
    toneMapping: 'aces',
    exposure: Math.pow(2, -0.39),
    environmentIntensity: 1,
    ambientIntensity: 0.8,
    keyIntensity: 0,
    fillIntensity: 0,
  }),
  authored: Object.freeze({
    toneMapping: 'neutral',
    exposure: 0.72,
    environmentIntensity: 0.3,
    ambientIntensity: 0.25,
    keyIntensity: 0.35,
    fillIntensity: 0.06,
  }),
  keyColor: 0xffffff,
  keyPosition: Object.freeze([3, 4, 6]),
  fillColor: 0xdceaff,
  fillPosition: Object.freeze([-4.8, 2.2, 2.6]),
  environmentBlur: 0.04,
});
