/**
 * Three.js Viewer Runtime 入口。
 *
 * 本文件负责模型加载、DIY 纹理映射、相机取景、按需渲染和资源释放。
 * 可调参数统一放在 runtime-config.mjs，Bridge 校验放在 runtime-protocol.mjs。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CAMERA_CONFIG,
  CONTROL_CONFIG,
  DEFAULT_RENDER_QUALITY,
  GRID_CONFIG,
  INTERACTION_QUALITY_REDUCTION_ENABLED,
  LIGHT_CONFIG,
  QUALITY_TUNING_LIMITS,
  READY_HINT_CONFIG,
  RENDER_QUALITY_CONFIG,
  STARTUP_CONFIG,
} from './runtime-config.mjs';
import {
  CASE_3D_RUNTIME_PROTOCOL_VERSION,
  classifyCase3dRuntimeError,
  getCase3dModelSourceKind,
  isCase3dCommandForRequest,
} from './runtime-protocol.mjs';

/** Mesh 名统一为小写，兼容模型导出工具产生的大小写差异。 */
function normalizeName(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * 创建模型 Loader。
 *
 * 项目模型统一为 GLB/GLTF，因此只保留 GLTFLoader：FBX/OBJ/STL 三条 Loader 及其依赖
 * 已从 Bundle 移除（约减少 10% 体积）。新增格式必须在此处补 Loader 并同步重新打包。
 */
function createLoader() {
  return new GLTFLoader();
}

/** 将 GLTFLoader 的返回值统一为可加入 Scene 的 Object3D。 */
function normalizeLoadedModel(loaded) {
  return loaded?.scene || loaded;
}

function modelBasePath(url) {
  const cleanUrl = String(url || '').split('#')[0].split('?')[0];
  const slashIndex = cleanUrl.lastIndexOf('/');
  return slashIndex >= 0 ? cleanUrl.slice(0, slashIndex + 1) : '';
}

/**
 * 解析本地文件二进制，并把同步异常收敛到同一个 onError 出口。
 *
 * 缓存 GLB 虽在本地读取，但其外部图片依赖仍位于原远端模型目录，
 * 因此 GLTF 资源根路径使用 resourceBaseUrl，而不是 app-cache 本地路径。
 */
function parseModelBuffer(loader, url, buffer, onLoad, onError, resourceBaseUrl = url) {
  try {
    loader.parse(buffer, modelBasePath(resourceBaseUrl), onLoad, onError);
  } catch (error) {
    onError(error);
  }
}

/**
 * Android WebView 对 file:// 的 fetch 支持不稳定，因此本地模型统一通过 XHR 读取二进制后解析。
 * status=0 是 WebView 成功读取本地文件时的正常状态。
 */
function loadLocalModelFile(loader, url, onLoad, onError, resourceBaseUrl = url) {
  const request = new XMLHttpRequest();
  request.open('GET', url, true);
  request.responseType = 'arraybuffer';
  request.onload = () => {
    const status = Number(request.status || 0);
    const buffer = request.response;
    if ((status === 0 || (status >= 200 && status < 400)) && buffer?.byteLength > 0) {
      parseModelBuffer(loader, url, buffer, onLoad, () => {
        onError(new Error('model parse failed (file)'));
      }, resourceBaseUrl);
      return;
    }
    onError(new Error(`model file read failed (status ${status})`));
  };
  request.onerror = () => {
    onError(new Error(`model file read failed (status ${Number(request.status || 0)})`));
  };
  request.send();
}

/** 释放材质及其直接持有的纹理，允许重复调用 Three.js dispose。 */
function disposeMaterial(material) {
  if (!material) return;
  for (const value of Object.values(material)) {
    if (value?.isTexture) value.dispose();
  }
  material.dispose?.();
}

/** 递归释放模型持有的几何体、材质和纹理，供切换模型与组件卸载共同使用。 */
function disposeObject(object) {
  object?.traverse?.((node) => {
    node.geometry?.dispose?.();
    if (Array.isArray(node.material)) node.material.forEach(disposeMaterial);
    else disposeMaterial(node.material);
  });
  for (const material of object?.userData?.case3dDetachedMaterials || []) {
    disposeMaterial(material);
  }
  if (object?.userData) delete object.userData.case3dDetachedMaterials;
  object?.removeFromParent?.();
}

function retainDetachedMaterial(model, material) {
  if (!material) return;
  if (!model.userData.case3dDetachedMaterials) {
    model.userData.case3dDetachedMaterials = new Set();
  }
  model.userData.case3dDetachedMaterials.add(material);
}

/** 读取指定可打印 Mesh 的 UV 包围范围；缺少 UV 时回退完整 0~1 区域。 */
function getUvBounds(model, meshName) {
  let result = null;
  model.traverse((node) => {
    if (result || !node.isMesh || normalizeName(node.name) !== meshName) return;
    const uv = node.geometry?.attributes?.uv;
    if (!uv?.count) return;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let index = 0; index < uv.count; index += 1) {
      minU = Math.min(minU, uv.getX(index));
      maxU = Math.max(maxU, uv.getX(index));
      minV = Math.min(minV, uv.getY(index));
      maxV = Math.max(maxV, uv.getY(index));
    }
    if ([minU, maxU, minV, maxV].every(Number.isFinite) && maxU > minU && maxV > minV) {
      result = {
        minU: Math.max(0, minU),
        maxU: Math.min(1, maxU),
        minV: Math.max(0, minV),
        maxV: Math.min(1, maxV),
      };
    }
  });
  return result || { minU: 0, maxU: 1, minV: 0, maxV: 1 };
}

/**
 * 按目标 Mesh 的 UV 范围生成方形贴图。受控尺寸可提升清晰度，同时避免原图直接占满显存。
 *
 * 只复制位图数据，不持有传入的 Image；调用方在绘入完成后即可释放原图。
 */
function createCanvasTexture(layers, bounds, maxSidePx, anisotropy) {
  const visibleLayers = layers.filter((layer) => layer?.image);
  if (!visibleLayers.length) return null;
  const size = Math.min(
    maxSidePx,
    Math.max(
      ...visibleLayers.map(({ image }) =>
        Math.max(1, image.naturalWidth || image.videoWidth || image.width || 1, image.naturalHeight || image.videoHeight || image.height || 1)
      )
    )
  );
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const x = bounds.minU * size;
  const y = (1 - bounds.maxV) * size;
  const targetWidth = Math.max(1, (bounds.maxU - bounds.minU) * size);
  const targetHeight = Math.max(1, (bounds.maxV - bounds.minV) * size);
  context.clearRect(0, 0, size, size);
  for (const { image, opacity = 1 } of visibleLayers) {
    const width = Math.max(1, image.naturalWidth || image.videoWidth || image.width || 1);
    const height = Math.max(1, image.naturalHeight || image.videoHeight || image.height || 1);
    context.globalAlpha = Math.max(0, Math.min(1, opacity));
    context.drawImage(image, 0, 0, width, height, x, y, targetWidth, targetHeight);
  }
  context.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 创建单个 Viewer Runtime。返回的 dispose 是幂等的，Host、pagehide 都可以调用。
 * 所有异步回调在写入场景前检查 disposed，避免卸载后重新持有 GPU 资源。
 */
function createRuntime(initialConfig) {
  if (initialConfig.protocolVersion !== CASE_3D_RUNTIME_PROTOCOL_VERSION) {
    throw new Error('unsupported case-3d protocol');
  }

  const config = { ...initialConfig };
  const root = document.getElementById('root');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    CAMERA_CONFIG.fov,
    1,
    CAMERA_CONFIG.initialNear,
    CAMERA_CONFIG.initialFar
  );
  const initialQuality = RENDER_QUALITY_CONFIG[config.renderQuality] || RENDER_QUALITY_CONFIG[DEFAULT_RENDER_QUALITY];
  const renderer = new THREE.WebGLRenderer({
    antialias: initialQuality.antialias,
    alpha: true,
    powerPreference: config.renderQuality === 'low' ? 'low-power' : 'high-performance',
  });
  const controls = new OrbitControls(camera, renderer.domElement);
  const textureLoader = new THREE.TextureLoader();
  const models = new Map();
  const stageLoads = new Map();
  const ownedTextures = new Set();
  /** 仍在读取字节的 Blob XHR；dispose 时统一中断，避免 ArrayBuffer 在卸载后继续占内存。 */
  const blobsInFlight = new Set();
  const timers = new Set();
  /** 在途的稳定帧 rAF 等待；pause / dispose 时立即放行，避免等待无限挂起。 */
  const frameWaiters = new Set();
  let environmentTarget = null;
  let grid = null;
  let animationFrame = null;
  let disposed = false;
  let paused = false;
  let activeIndex = config.activeIndex || 0;
  let currentSingleModel = null;
  let lastTapAt = 0;
  let resizeObserver = null;
  let viewportWidth = 0;
  let viewportHeight = 0;
  let interactionActive = false;
  let contextLost = false;
  let stageActivation = 0;
  let startupComplete = false;
  let startupPromise = null;
  let readyHintStartedAt = null;
  let readyHintCameraOffset = null;
  let readyHintTimer = null;
  let hasReportedQuality = false;
  const readyHintAxis = new THREE.Vector3(0, 1, 0);

  /** 获取当前画质档；非法值安全回退集中配置的默认档。 */
  function getQualityConfig() {
    return RENDER_QUALITY_CONFIG[config.renderQuality] || RENDER_QUALITY_CONFIG[DEFAULT_RENDER_QUALITY];
  }

  /** 向 RN Host 发送带 requestId 的版本化事件。 */
  function send(type, payload = {}) {
    if (disposed && type !== 'case3d:disposed') return;
    window.ReactNativeWebView?.postMessage(
      JSON.stringify({ type, requestId: config.requestId, payload })
    );
  }

  /** 注册可在 dispose 中统一清理的定时器。 */
  function setTimer(callback, delay) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      callback();
    }, delay);
    timers.add(timer);
    return timer;
  }

  /** 同步 DOM、Canvas 清屏色和网格可见性。 */
  function applyBackground() {
    const transparent = config.presentationMode === 'transparent';
    const black = config.presentationMode === 'black' || config.presentationMode === 'blackGrid';
    const color = transparent ? 'transparent' : black ? '#000000' : config.backgroundColor || '#FFFFFF';
    document.documentElement.style.background = color;
    document.body.style.background = color;
    root.style.background = color;
    renderer.setClearColor(black ? 0x000000 : 0xffffff, transparent ? 0 : 1);
    if (grid) grid.visible = config.presentationMode === 'blackGrid';
  }

  /**
   * 应用静止或交互态画质；Canvas CSS 尺寸不随内部像素尺寸变化。
   * 不再以 WebView devicePixelRatio 作为上限，避免同一档位在 Android/iOS 得到不同 Drawing Buffer。
   */
  function applyQuality(pixelRatioOverride) {
    const selected = getQualityConfig();
    const requestedPixelRatio = pixelRatioOverride ?? selected.pixelRatio;
    const pixelRatio = Math.min(
      QUALITY_TUNING_LIMITS.pixelRatio.hardMax,
      Math.max(QUALITY_TUNING_LIMITS.pixelRatio.hardMin, requestedPixelRatio)
    );
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(Math.max(1, root.clientWidth), Math.max(1, root.clientHeight), true);
  }

  /** 把最终生效的画质回传给原生侧，区分默认档、页面选档和临时降分辨率。 */
  function reportQualityOnce(qualityPhase) {
    if (hasReportedQuality) return;
    hasReportedQuality = true;
    const requestedQuality = config.renderQuality;
    const effectiveQuality = RENDER_QUALITY_CONFIG[requestedQuality]
      ? requestedQuality
      : DEFAULT_RENDER_QUALITY;
    const selected = RENDER_QUALITY_CONFIG[effectiveQuality];
    const devicePixelRatio = window.devicePixelRatio || 1;
    const targetPixelRatio = Math.min(
      QUALITY_TUNING_LIMITS.pixelRatio.hardMax,
      Math.max(QUALITY_TUNING_LIMITS.pixelRatio.hardMin, selected.pixelRatio)
    );
    const appliedPixelRatio = renderer.getPixelRatio();
    const cssViewportWidth = Math.max(1, root.clientWidth);
    const cssViewportHeight = Math.max(1, root.clientHeight);
    const drawingBufferWidth = renderer.domElement.width;
    const drawingBufferHeight = renderer.domElement.height;
    // custom 是旧查看器的高保真兼容档（2048 纹理 + 8 倍各向异性），等级高于当前默认档 high。
    const qualityRank = { low: 0, performance: 1, balanced: 2, high: 3, custom: 4 };
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    send('case3d:quality-profile', {
      qualityPhase,
      requestedQuality: String(requestedQuality || ''),
      effectiveQuality,
      defaultQuality: DEFAULT_RENDER_QUALITY,
      usedDefaultQuality: effectiveQuality !== requestedQuality,
      matchesDefaultQuality: effectiveQuality === DEFAULT_RENDER_QUALITY,
      belowDefaultQuality:
        qualityRank[effectiveQuality] < qualityRank[DEFAULT_RENDER_QUALITY],
      temporaryPixelRatioReduction: appliedPixelRatio + 0.001 < targetPixelRatio,
      configuredPixelRatio: selected.pixelRatio,
      devicePixelRatio,
      targetPixelRatio,
      appliedPixelRatio,
      cssViewportWidth,
      cssViewportHeight,
      drawingBufferWidth,
      drawingBufferHeight,
      interactionQualityReductionEnabled: INTERACTION_QUALITY_REDUCTION_ENABLED,
      interactionPixelRatio:
        getQualityConfig().interactionPixelRatio ?? CONTROL_CONFIG.interactionPixelRatio,
      textureMaxSidePx: selected.textureMaxSidePx,
      requestedAnisotropy: selected.textureAnisotropy,
      maxAnisotropy,
      effectiveAnisotropy: Math.min(selected.textureAnisotropy, maxAnisotropy),
      antialias: Boolean(renderer.getContext().getContextAttributes()?.antialias),
    });
  }

  /** 等待一帧 rAF；暂停或销毁时必须立即结束，避免等待被无限挂起。 */
  function waitForAnimationFrame() {
    return new Promise((resolve) => {
      if (disposed || paused) {
        resolve();
        return;
      }
      let settled = false;
      // 兜底：帧回调被 WebView 节流或暂停时（首帧超时约等于 2 帧预算），保证等待有界结束。
      const timer = setTimer(() => {
        settle();
      }, STARTUP_CONFIG.stableFrameTimeoutMs);
      frameWaiters.add(settle);

      function settle() {
        if (settled) return;
        settled = true;
        frameWaiters.delete(settle);
        if (timer !== null) {
          clearTimeout(timer);
          timers.delete(timer);
        }
        resolve();
      }

      requestAnimationFrame(() => {
        if (!disposed && !paused) {
          controls.update();
          renderer.render(scene, camera);
        }
        settle();
      });
    });
  }

  /** 直接提交指定数量的 WebGL 帧；模型成功事件必须等待这些帧完成，但不得无限挂起。 */
  async function renderStableFrames(frameCount = STARTUP_CONFIG.stableFrameCount) {
    for (let count = 0; count < frameCount; count += 1) {
      await waitForAnimationFrame();
      // 暂停或销毁时不提交后续帧：恢复后会按当前帧重新计时。
      if (disposed || paused) return;
    }
  }

  /** 延后创建 PMREM，避免 Android 在模型/纹理解码峰值期间同时申请环境贴图显存。 */
  function ensureEnvironmentReady() {
    if (environmentTarget || disposed) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environmentTarget = pmrem.fromScene(room, LIGHT_CONFIG.environmentBlur);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = (usesAuthoredMaterials
      ? LIGHT_CONFIG.authored
      : LIGHT_CONFIG.mapped).environmentIntensity;
    room.dispose();
    pmrem.dispose();
  }

  /** 首次显示完成低成本预热、目标画质升级和稳定帧提交，后续切换只补稳定帧。 */
  async function settleVisibleFrame() {
    if (startupComplete) {
      await renderStableFrames();
      return;
    }
    if (!startupPromise) {
      startupPromise = (async () => {
        await renderStableFrames();
        if (config.progressiveStartup) {
          await new Promise((resolve) => setTimer(resolve, STARTUP_CONFIG.qualityUpgradeDelayMs));
          if (disposed) return;
          ensureEnvironmentReady();
          applyQuality();
          reportQualityOnce('target-ready');
          await renderStableFrames();
        }
        if (!disposed) {
          startupComplete = true;
          renderer.domElement.style.opacity = '1';
        }
      })();
    }
    await startupPromise;
  }

  /** 按需渲染一帧；只有首次提示动画会以有界定时器继续请求下一帧。 */
  function render(timestamp) {
    animationFrame = null;
    if (disposed || paused) return;
    if (readyHintStartedAt !== null && readyHintCameraOffset) {
      const progress = Math.min((timestamp - readyHintStartedAt) / READY_HINT_CONFIG.durationMs, 1);
      const angle = Math.sin(progress * Math.PI * 2) * READY_HINT_CONFIG.amplitudeRadians;
      camera.position
        .copy(readyHintCameraOffset)
        .applyAxisAngle(readyHintAxis, angle)
        .add(controls.target);
      camera.lookAt(controls.target);
      renderer.render(scene, camera);
      if (progress < 1) {
        readyHintTimer = setTimer(() => {
          readyHintTimer = null;
          invalidate();
        }, READY_HINT_CONFIG.frameIntervalMs);
      } else {
        readyHintStartedAt = null;
        readyHintCameraOffset = null;
        controls.update();
        invalidate();
      }
      return;
    }
    controls.update();
    renderer.render(scene, camera);
  }

  /** 合并同一事件循环中的刷新请求，避免无意义的常驻 60 FPS 渲染。 */
  function invalidate() {
    if (!disposed && !paused && animationFrame === null) animationFrame = requestAnimationFrame(render);
  }

  /** 容器尺寸稳定后同步相机宽高比并重新取景，防止首次布局造成模型放大。 */
  function resize() {
    if (disposed) return;
    const width = Math.max(1, root.clientWidth);
    const height = Math.max(1, root.clientHeight);
    if (width === viewportWidth && height === viewportHeight) return;
    viewportWidth = width;
    viewportHeight = height;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, true);
    const activeModel = config.mode === 'single' ? currentSingleModel : models.get(activeIndex);
    if (activeModel) frameObject(activeModel);
    invalidate();
  }

  /** 网格先按模型底部定位，再固定到相机视图；旋转模型视角时不随模型移动。 */
  function updateGridForObject(box, size) {
    if (!grid) return;
    scene.attach(grid);
    const maxDimension = Math.max(size.x, size.y, size.z, 0.01);
    grid.scale.setScalar((maxDimension * GRID_CONFIG.modelSizeMultiplier) / GRID_CONFIG.baseSize);
    grid.position.set(
      (box.min.x + box.max.x) / 2,
      box.min.y - maxDimension * GRID_CONFIG.floorGapRatio,
      (box.min.z + box.max.z) / 2
    );
  }

  /** 停止左右查看提示并精确恢复提示前的相机位置。 */
  function stopReadyHint() {
    if (readyHintTimer !== null) {
      clearTimeout(readyHintTimer);
      timers.delete(readyHintTimer);
      readyHintTimer = null;
    }
    if (readyHintStartedAt === null || !readyHintCameraOffset) return;
    camera.position.copy(readyHintCameraOffset).add(controls.target);
    camera.lookAt(controls.target);
    readyHintStartedAt = null;
    readyHintCameraOffset = null;
    controls.update();
  }

  /** 首次就绪后保持目标画质左右摆动，避免重设 Canvas 造成闪烁。 */
  function startReadyHint() {
    if (!config.autoRotateOnReady || config.mode !== 'single' || interactionActive) return;
    stopReadyHint();
    readyHintStartedAt = performance.now();
    readyHintCameraOffset = camera.position.clone().sub(controls.target);
    invalidate();
  }

  /** 根据横纵视场角和模型包围盒计算安全距离，使不同屏幕比例下模型完整且尺寸稳定。 */
  function frameObject(object) {
    let box = new THREE.Box3().setFromObject(object);
    let center = box.getCenter(new THREE.Vector3());
    if (!object.userData.case3dFramed) {
      object.position.sub(center);
      object.userData.case3dFramed = true;
      object.userData.case3dBaseX = object.position.x;
      object.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(object);
      center = box.getCenter(new THREE.Vector3());
    }
    const size = box.getSize(new THREE.Vector3());
    const verticalFov = (camera.fov * Math.PI) / 180;
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
    const fitHeightDistance = size.y / (2 * Math.tan(verticalFov / 2));
    const fitWidthDistance = size.x / (2 * Math.tan(horizontalFov / 2));
    const fitDepthDistance = size.z * CAMERA_CONFIG.depthFitMultiplier;
    const fitScale = Number(
      config.cameraFitScale ||
        (config.presentationMode === 'black' || config.presentationMode === 'blackGrid'
          ? CAMERA_CONFIG.blackModeFitScale
          : CAMERA_CONFIG.defaultFitScale)
    );
    const distance = Math.max(fitHeightDistance, fitWidthDistance, fitDepthDistance, 0.01) * fitScale;
    updateGridForObject(box, size);
    const viewportOffsetX = Number(config.modelViewportOffsetX || 0);
    const targetX = center.x + viewportOffsetX;
    const distanceMultiplier = config.cameraFitScale || config.presentationMode === 'black' || config.presentationMode === 'blackGrid'
      ? 1
      : CAMERA_CONFIG.defaultDistanceMultiplier;
    camera.near = Math.max(CAMERA_CONFIG.initialNear, distance / CAMERA_CONFIG.nearDistanceDivisor);
    camera.far = Math.max(CAMERA_CONFIG.minFar, distance * CAMERA_CONFIG.farDistanceMultiplier);
    camera.position.set(targetX, center.y, center.z + distance * distanceMultiplier);
    camera.updateProjectionMatrix();
    controls.target.set(targetX, center.y, center.z);
    controls.minDistance = Math.max(distance * CAMERA_CONFIG.minControlDistanceRatio, CAMERA_CONFIG.initialNear);
    controls.maxDistance = distance * CAMERA_CONFIG.maxControlDistanceRatio;
    controls.update();
    controls.saveState();
    camera.attach(grid);
    return size;
  }

  /** 解码会话纹理并登记所有权；卸载后完成的纹理会立即释放。 */
  function getTextureSourceKind(uri) {
    return getCase3dModelSourceKind(uri);
  }

  function getSafeTextureUri(uri) {
    return String(uri || '').split('#')[0].split('?')[0];
  }

  /**
   * 释放一张已解码纹理并撤销所有权登记。
   *
   * 原始位图只用于 createCanvasTexture 的一次绘制，派生 CanvasTexture 生成后
   * 就不再被引用；越早释放越能压低渲染进程峰值内存（M2）。重复调用是安全的。
   */
  function releaseDecodedTexture(texture) {
    if (!texture) return;
    ownedTextures.delete(texture);
    texture.dispose();
  }

  /**
   * Android WebView 支持直接以 file:// URL 解码；此时可省掉 ArrayBuffer + Blob 两份中间拷贝（M2）。
   * iOS WKWebView 对 file:// 的 ImageLoader 支持不可靠，继续走 Blob 路径，行为不变。
   */
  const DIRECT_TEXTURE_DECODE_ENABLED = /Android/i.test(String(navigator.userAgent || ''));

  /** Read bytes before decoding so iOS WKWebView can use a Blob URL instead of file:// ImageLoader. */
  function readTextureAsBlobUrl(uri, label) {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('GET', uri, true);
      request.responseType = 'arraybuffer';
      blobsInFlight.add(request);
      request.onload = () => {
        blobsInFlight.delete(request);
        const status = Number(request.status || 0);
        const bytes = request.response;
        const contentType = request.getResponseHeader('content-type') || 'application/octet-stream';
        if ((status !== 0 && (status < 200 || status >= 400)) || !bytes?.byteLength) {
          reject(new Error('texture read failed: ' + label + ' (' + getTextureSourceKind(uri) + ', status ' + status + ', bytes ' + Number(bytes?.byteLength || 0) + ', uri ' + getSafeTextureUri(uri) + ')'));
          return;
        }
        const blob = new Blob([bytes], { type: contentType });
        resolve({ blobUrl: URL.createObjectURL(blob), status, contentType });
      };
      request.onerror = () => {
        blobsInFlight.delete(request);
        reject(new Error('texture read failed: ' + label + ' (' + getTextureSourceKind(uri) + ', status ' + Number(request.status || 0) + ', uri ' + getSafeTextureUri(uri) + ')'));
      };
      // dispose 会中断在途读取；这里给出明确的结束原因，避免 Promise 永久悬挂。
      request.onabort = () => {
        blobsInFlight.delete(request);
        reject(new Error('texture read aborted: ' + label));
      };
      request.send();
    });
  }

  /** 统一用 TextureLoader 解码，解码完成即回收 Blob URL（若存在），并登记纹理所有权。 */
  function decodeTexture(url, { uri, label, status, contentType, path, blobUrl }) {
    return new Promise((resolve, reject) => {
      textureLoader.load(
        url,
        (texture) => {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          if (disposed) {
            texture.dispose();
            reject(new Error('disposed'));
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.flipY = false;
          ownedTextures.add(texture);
          send('case3d:texture-debug', {
            label,
            source: getSafeTextureUri(uri),
            sourceKind: getTextureSourceKind(uri),
            status,
            contentType,
            path,
            phase: 'decoded',
          });
          resolve(texture);
        },
        undefined,
        () => {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          reject(
            new Error(
              'texture decode failed: ' + label + ' (' + getSafeTextureUri(uri) + ', ' + contentType + ')'
            )
          );
        }
      );
    });
  }

  /** Blob 路径：读字节 → Blob URL → 解码。 */
  function loadTextureViaBlob(uri, label) {
    return readTextureAsBlobUrl(uri, label).then(({ blobUrl, status, contentType }) =>
      decodeTexture(blobUrl, {
        uri,
        label,
        status,
        contentType,
        path: 'blob',
        blobUrl,
      })
    );
  }

  /**
   * 解码一张会话纹理。
   *
   * Android 优先直接解码 file://，失败则自动回退 Blob 路径（只重试一次），
   * 保证任何一张纹理都不会因为省拷贝而变得不可用。
   */
  function loadTexture(uri, label = 'unknown') {
    if (!uri) return Promise.resolve(null);
    if (!DIRECT_TEXTURE_DECODE_ENABLED) {
      return loadTextureViaBlob(uri, label);
    }
    return decodeTexture(uri, { uri, label, path: 'direct' }).catch((error) => {
      if (disposed) throw error;
      send('case3d:texture-debug', {
        label,
        source: getSafeTextureUri(uri),
        path: 'direct',
        phase: 'direct-fallback',
        reason: String(error?.message || error),
      });
      return loadTextureViaBlob(uri, label);
    });
  }

  /** 加载单个模型；缓存文件读取失败时保留远端 URL 的一次回退机会。 */
  function loadModel(item) {
    const loader = createLoader();
    if (loader.manager) {
      loader.manager.onError = (url) => {
        send('case3d:texture-debug', {
          label: 'model-resource',
          source: getSafeTextureUri(url),
          sourceKind: getTextureSourceKind(url),
          phase: 'resource-error',
        });
      };
    }
    return new Promise((resolve, reject) => {
      const handleLoaded = (loaded) => {
        const model = normalizeLoadedModel(loaded);
        if (!model || disposed) {
          disposeObject(model);
          reject(new Error(disposed ? 'disposed' : 'model normalize failed'));
          return;
        }
        resolve(model);
      };
      const handleError = (error) => {
        if (disposed) {
          reject(new Error('disposed'));
          return;
        }
        if (item.modelFallbackUrl && item.modelFallbackUrl !== item.modelUrl) {
          loadModel({ ...item, modelUrl: item.modelFallbackUrl, modelFallbackUrl: undefined }).then(resolve, reject);
          return;
        }
        const sourceKind = getCase3dModelSourceKind(item.modelUrl);
        const message = error instanceof Error ? error.message : 'model load failed';
        reject(new Error(`${message} (${sourceKind})`));
      };
      if (getCase3dModelSourceKind(item.modelUrl) === 'file') {
        loadLocalModelFile(
          loader,
          item.modelUrl,
          handleLoaded,
          handleError,
          item.modelFallbackUrl || item.modelUrl
        );
        return;
      }
      loader.load(item.modelUrl, handleLoaded, undefined, handleError);
    });
  }

  /** 用无光照材质替换可打印 Mesh，确保用户图片颜色不受场景灯光二次染色。 */
  function replacePrintableMaterial(model, node, texture, opacity = 1, renderOrder = 20) {
    if (!node.isMesh || !texture) return false;
    const sourceMaterials = Array.isArray(node.material) ? node.material : [node.material];
    sourceMaterials.forEach((material) => retainDetachedMaterial(model, material));
    node.material = new THREE.MeshBasicMaterial({
      map: texture,
      color: 0xffffff,
      transparent: true,
      opacity,
      alphaTest: 0.01,
      depthWrite: false,
      // 背景印刷面可能位于手机背板内部（如 iPhone 14 摄像头周围），不能被背板深度裁掉。
      // 仍由原网格的轮廓/开孔和 FrontSide 限定覆盖；前景保留深度测试及原有层间距。
      depthTest: normalizeName(node.name) !== 'background',
      side: THREE.FrontSide,
      toneMapped: false,
    });
    node.renderOrder = renderOrder;
    return true;
  }

  /**
   * 保留模型作者材质，只克隆透明材质的实例状态并固定排序。
   * 原材质延迟到 Runtime 销毁时统一释放，避免共享材质仍被其它 Mesh 使用时提前失效。
   */
  function stabilizeAuthoredMaterials(model) {
    let transparentIndex = 0;
    model.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const sourceMaterials = Array.isArray(node.material) ? node.material : [node.material];
      let hasTransparentMaterial = false;
      const nextMaterials = sourceMaterials.map((sourceMaterial) => {
        if (!sourceMaterial.transparent) return sourceMaterial;
        hasTransparentMaterial = true;
        retainDetachedMaterial(model, sourceMaterial);
        const nextMaterial = sourceMaterial.clone();
        nextMaterial.depthTest = true;
        nextMaterial.depthWrite = false;
        nextMaterial.needsUpdate = true;
        return nextMaterial;
      });
      node.material = Array.isArray(node.material) ? nextMaterials : nextMaterials[0];
      if (!hasTransparentMaterial) return;
      const name = normalizeName(node.name);
      if (name === 'base') node.renderOrder = 10;
      else if (name === 'background') node.renderOrder = 20;
      else if (name === 'foreground') node.renderOrder = 30;
      else {
        transparentIndex += 1;
        node.renderOrder = transparentIndex;
      }
    });
  }

  /**
   * 准备模型与业务纹理，完成 Mesh 契约映射后才向原生侧报告加载成功。
   *
   * 时序（M2）：模型解析在后台并行推进，纹理串行解码，背景原图用完即释放，
   * 因此渲染进程内同时驻留的原始位图峰值为 2 张（原实现为 3 张）。
   */
  async function initializeSingle() {
    send('case3d:loading');
    const modelTask = loadModel({ modelUrl: config.modelUrl, modelFallbackUrl: config.modelFallbackUrl });
    // 纹理解码期间模型可能先失败；这里先挂一个空处理器避免触发「未处理的 Promise 拒绝」告警，
    // 错误仍会在下面的 await modelTask 处原样抛出。
    modelTask.catch(() => {});
    // 纹理按「解码 → 生成 CanvasTexture → 立即释放原图」推进（M2）：
    // 背景与前景先解码（各自都与模型解析并行），背景原图在生成 backgroundTexture 后即释放，
    // 因此渲染进程内同时驻留的原始位图最多 2 张，而不是原来的 3 张。
    const backgroundRaw = await loadTexture(config.backgroundTextureUri, 'background');
    const foregroundRaw = await loadTexture(config.foregroundTextureUri, 'foreground');
    const model = await modelTask;
    if (disposed) return;

    const meshNames = [];
    let hasBackgroundMesh = false;
    model.traverse((node) => {
      if (!node.isMesh) return;
      meshNames.push(node.name || '');
      if (normalizeName(node.name) === 'background') hasBackgroundMesh = true;
    });

    let appliedBackground = false;
    let appliedForeground = false;
    if (config.renderModelAsAuthored) {
      stabilizeAuthoredMaterials(model);
    } else {
      const qualityConfig = getQualityConfig();
      const textureMaxSidePx = qualityConfig.textureMaxSidePx;
      const textureAnisotropy = Math.min(
        qualityConfig.textureAnisotropy,
        renderer.capabilities.getMaxAnisotropy()
      );
      const backgroundBounds = getUvBounds(model, 'background');
      const foregroundBounds = getUvBounds(model, 'foreground');
      // 只创建实际会绑定到 Mesh 的派生纹理，避免高清档产生无消费者的 1536² CanvasTexture。
      const backgroundTexture = hasBackgroundMesh
        ? createCanvasTexture(
            [{ image: backgroundRaw?.image }],
            backgroundBounds,
            textureMaxSidePx,
            textureAnisotropy
          )
        : null;
      // 只有「单 Mesh 模型」或「前景与圆环都未提供」时，背景原图才会在后续合成中再次使用；
      // 标准双层模型在此处即可释放背景原图，把峰值让给接下来解码的前景与圆环。
      const backgroundRawNeededLater =
        !hasBackgroundMesh || (!config.foregroundTextureUri && !config.ringTextureUri);
      if (!backgroundRawNeededLater) {
        releaseDecodedTexture(backgroundRaw);
      }
      const ringRaw = await loadTexture(config.ringTextureUri, 'ring');
      if (disposed) return;

      // 圆环原图到手后才组装图层；顺序沿用既有约定，圆环在上/在下由配置决定。
      const foregroundLayers = config.foregroundTextureUnderRing
        ? [{ image: foregroundRaw?.image }, { image: ringRaw?.image }]
        : [{ image: ringRaw?.image }, { image: foregroundRaw?.image }];
      const foregroundTexture = createCanvasTexture(
        foregroundLayers,
        foregroundBounds,
        textureMaxSidePx,
        textureAnisotropy
      );
      const backgroundForForeground = hasBackgroundMesh && !foregroundTexture
        ? createCanvasTexture(
            [{ image: backgroundRaw?.image }],
            foregroundBounds,
            textureMaxSidePx,
            textureAnisotropy
          )
        : null;
      const fallbackComposite = !hasBackgroundMesh
        ? createCanvasTexture(
            [{ image: backgroundRaw?.image, opacity: config.backgroundLayerOpacity }, ...foregroundLayers],
            foregroundBounds,
            textureMaxSidePx,
            textureAnisotropy
          )
        : null;
      [backgroundTexture, foregroundTexture, backgroundForForeground, fallbackComposite]
        .filter(Boolean)
        .forEach((texture) => ownedTextures.add(texture));
      // TextureLoader 产物只承担图片解码；CanvasTexture 已生成后即可提前释放其 WebGL 资源。
      // releaseDecodedTexture 幂等，已提前释放的背景原图会被安全跳过。
      [backgroundRaw, foregroundRaw, ringRaw].forEach(releaseDecodedTexture);

      model.traverse((node) => {
        const name = normalizeName(node.name);
        if (name === 'background') {
          node.visible = Boolean(backgroundTexture);
          appliedBackground = replacePrintableMaterial(
            model,
            node,
            backgroundTexture,
            config.backgroundLayerOpacity,
            20
          );
        }
        if (name === 'foreground') {
          const texture = fallbackComposite || foregroundTexture || backgroundForForeground;
          appliedForeground = replacePrintableMaterial(model, node, texture, 1, 30);
        }
      });
    }

    currentSingleModel = model;
    scene.add(model);
    frameObject(model);
    invalidate();
    await settleVisibleFrame();
    if (disposed) return;
    send('case3d:model-loaded', {
      appliedBackground,
      appliedForeground,
      hasBackgroundTexture: Boolean(config.backgroundTextureUri),
      hasForegroundTexture: Boolean(config.foregroundTextureUri),
      meshNames,
    });
    startReadyHint();
  }

  /** 确保舞台指定索引只有一个在途任务；失效任务完成后必须立即销毁，不能重新入场。 */
  function ensureStageModel(index) {
    const item = config.models[index];
    if (!item || disposed) return Promise.resolve(null);
    const existingModel = models.get(index);
    if (existingModel) return Promise.resolve(existingModel);
    const existingLoad = stageLoads.get(index);
    if (existingLoad) return existingLoad.promise;

    const token = { valid: true };
    send('case3d:stage-model-loading', { activeIndex: index });
    const promise = loadModel(item)
      .then((model) => {
        const ownsResult = !disposed && token.valid && stageLoads.get(index)?.token === token;
        if (!ownsResult) {
          disposeObject(model);
          return null;
        }
        stageLoads.delete(index);
        stabilizeAuthoredMaterials(model);
        models.set(index, model);
        scene.add(model);
        positionStageModels();
        invalidate();
        return model;
      })
      .catch((error) => {
        const ownsError = !disposed && token.valid && stageLoads.get(index)?.token === token;
        if (stageLoads.get(index)?.token === token) stageLoads.delete(index);
        if (ownsError) {
          send('case3d:stage-model-error', { activeIndex: index, message: String(error) });
        }
        return null;
      });
    stageLoads.set(index, { token, promise });
    return promise;
  }

  /** 根据活动模型宽度排列邻近模型，未开启邻居展示时只显示中心项。 */
  function positionStageModels() {
    const activeModel = models.get(activeIndex);
    const activeSize = activeModel ? new THREE.Box3().setFromObject(activeModel).getSize(new THREE.Vector3()) : null;
    const spacing = Math.max(activeSize?.x || 1, 1) * 1.35;
    for (const [index, model] of models) {
      if (!model) continue;
      model.visible = config.showNeighborModels || index === activeIndex;
      model.position.x = Number(model.userData.case3dBaseX || 0) + (index - activeIndex) * spacing;
    }
  }

  /** 释放预加载半径外的模型，限制舞台长期切换后的显存增长。 */
  function trimStageModels() {
    for (const [index, model] of models) {
      if (Math.abs(index - activeIndex) > config.preloadRadius) {
        if (model) disposeObject(model);
        models.delete(index);
      }
    }
    for (const [index, load] of stageLoads) {
      if (Math.abs(index - activeIndex) > config.preloadRadius) {
        load.token.valid = false;
        stageLoads.delete(index);
      }
    }
  }

  /** 活动模型优先完成稳定帧，邻居随后串行预载，降低模型解析/显存申请峰值。 */
  async function activateStage(index) {
    const activation = ++stageActivation;
    activeIndex = Math.max(0, Math.min(index, config.models.length - 1));
    const requestedIndex = activeIndex;
    trimStageModels();
    positionStageModels();
    const activeModel = await ensureStageModel(requestedIndex);
    if (!activeModel || disposed || activation !== stageActivation || requestedIndex !== activeIndex) return;
    positionStageModels();
    frameObject(activeModel);
    invalidate();
    await settleVisibleFrame();
    if (disposed || activation !== stageActivation || requestedIndex !== activeIndex) return;
    send('case3d:stage-model-loaded', { activeIndex: requestedIndex });

    const neighborIndexes = [];
    for (let distance = 1; distance <= config.preloadRadius; distance += 1) {
      neighborIndexes.push(requestedIndex - distance, requestedIndex + distance);
    }
    for (const neighborIndex of neighborIndexes) {
      if (disposed || activation !== stageActivation) return;
      await ensureStageModel(neighborIndex);
    }
  }

  /** 校验并启动多模型舞台。 */
  async function initializeStage() {
    if (!config.models?.length) throw new Error('stage has no models');
    await activateStage(activeIndex);
    if (disposed) return;
    send('case3d:stage-ready', { activeIndex });
  }

  /**
   * 幂等释放全部 JS、Three.js 与 WebGL 资源。
   * 页面卸载、WebView 重建和 pagehide 都可以安全调用，避免残留 Context 导致后续预览闪退。
   */
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    // 在途的稳定帧等待立即结束，避免卸载后仍有 Promise 悬挂。
    for (const settle of [...frameWaiters]) settle();
    window.removeEventListener('resize', resize);
    resizeObserver?.disconnect();
    resizeObserver = null;
    for (const request of blobsInFlight) request.abort();
    blobsInFlight.clear();
    document.removeEventListener('message', handleMessage);
    window.removeEventListener('message', handleMessage);
    window.removeEventListener('pagehide', dispose);
    controls.dispose();
    for (const load of stageLoads.values()) load.token.valid = false;
    stageLoads.clear();
    for (const model of models.values()) disposeObject(model);
    models.clear();
    disposeObject(currentSingleModel);
    currentSingleModel = null;
    for (const texture of ownedTextures) texture.dispose();
    ownedTextures.clear();
    grid?.geometry?.dispose();
    disposeMaterial(grid?.material);
    environmentTarget?.dispose();
    renderer.renderLists.dispose();
    renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.width = 1;
    renderer.domElement.height = 1;
    renderer.domElement.remove();
    send('case3d:disposed');
  }

  /** 处理 Host 命令；任何不属于当前 requestId 的消息都会被忽略。 */
  function handleMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!isCase3dCommandForRequest(message, config.requestId)) return;
    if (message.type === 'case3d:set-active' && config.mode === 'stage') {
      void activateStage(Number(message.activeIndex || 0));
      return;
    }
    if (message.type === 'case3d:update-options') {
      config.cameraFitScale = message.cameraFitScale;
      config.modelViewportOffsetX = message.modelViewportOffsetX;
      config.presentationMode = message.presentationMode;
      applyBackground();
      // 画质不支持运行期变更（R4）：本档位的原生生成本与已生成的 CanvasTexture 不会跟随更新，
      // 因此忽略载荷中的 renderQuality；画质变化必须由 Host 重建请求与会话。
      // 取景参数变化必须重新取景（R3），否则画面保持旧构图。
      const activeModel = config.mode === 'single' ? currentSingleModel : models.get(activeIndex);
      if (activeModel) frameObject(activeModel);
      invalidate();
      return;
    }
    if (message.type !== 'case3d:command') return;
    if (message.command === 'dispose') dispose();
    if (message.command === 'pause') {
      paused = true;
      if (animationFrame !== null) cancelAnimationFrame(animationFrame);
      animationFrame = null;
      // 显式中断在途的稳定帧等待，让 settleVisibleFrame 立即结束而不是挂到 rAF 被节流。
      for (const settle of [...frameWaiters]) settle();
    }
    if (message.command === 'resume') {
      paused = false;
      invalidate();
    }
    if (message.command === 'reset') {
      controls.reset();
      const activeModel = config.mode === 'single' ? currentSingleModel : models.get(activeIndex);
      if (activeModel) frameObject(activeModel);
      invalidate();
    }
  }

  function handleContextLost(event) {
    event.preventDefault();
    if (contextLost || disposed) return;
    contextLost = true;
    send('case3d:error', { code: 'webgl', message: 'WebGL context lost' });
  }

  const usesAuthoredMaterials = config.mode === 'stage' || config.renderModelAsAuthored;
  const renderProfile = usesAuthoredMaterials ? LIGHT_CONFIG.authored : LIGHT_CONFIG.mapped;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = renderProfile.toneMapping === 'neutral'
    ? THREE.NeutralToneMapping
    : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = renderProfile.exposure;
  renderer.domElement.style.opacity = '0';
  renderer.domElement.style.transition = 'opacity 120ms ease-out';
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
  root.appendChild(renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = CONTROL_CONFIG.dampingFactor;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.rotateSpeed = CONTROL_CONFIG.rotateSpeed;
  controls.minPolarAngle = CONTROL_CONFIG.minPolarAngle;
  controls.maxPolarAngle = CONTROL_CONFIG.maxPolarAngle;
  controls.minAzimuthAngle = CONTROL_CONFIG.minAzimuthAngle;
  controls.maxAzimuthAngle = CONTROL_CONFIG.maxAzimuthAngle;
  controls.addEventListener('change', invalidate);
  controls.addEventListener('start', () => {
    stopReadyHint();
    if (!interactionActive) {
      interactionActive = true;
      if (INTERACTION_QUALITY_REDUCTION_ENABLED) {
        applyQuality(getQualityConfig().interactionPixelRatio ?? CONTROL_CONFIG.interactionPixelRatio);
      }
    }
    const now = Date.now();
    if (now - lastTapAt < CONTROL_CONFIG.doublePressIntervalMs) send('case3d:double-press');
    lastTapAt = now;
  });
  controls.addEventListener('end', () => {
    if (!interactionActive) return;
    interactionActive = false;
    if (INTERACTION_QUALITY_REDUCTION_ENABLED) applyQuality();
    invalidate();
  });
  scene.add(new THREE.AmbientLight(0xffffff, renderProfile.ambientIntensity));
  const keyLight = new THREE.DirectionalLight(LIGHT_CONFIG.keyColor, renderProfile.keyIntensity);
  keyLight.position.set(...LIGHT_CONFIG.keyPosition);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(LIGHT_CONFIG.fillColor, renderProfile.fillIntensity);
  fillLight.position.set(...LIGHT_CONFIG.fillPosition);
  scene.add(fillLight);
  if (!config.progressiveStartup) ensureEnvironmentReady();
  grid = new THREE.GridHelper(
    GRID_CONFIG.baseSize,
    GRID_CONFIG.divisions,
    GRID_CONFIG.centerColor,
    GRID_CONFIG.lineColor
  );
  scene.add(camera);
  scene.add(grid);
  applyBackground();
  applyQuality(config.progressiveStartup ? STARTUP_CONFIG.progressivePixelRatio : undefined);
  if (!config.progressiveStartup) reportQualityOnce('target-ready');
  resize();
  window.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
  }
  document.addEventListener('message', handleMessage);
  window.addEventListener('message', handleMessage);
  window.addEventListener('pagehide', dispose, { once: true });

  const initialization = config.mode === 'single' ? initializeSingle() : initializeStage();
  initialization.catch((error) => {
    send('case3d:error', {
      code: classifyCase3dRuntimeError(error),
      message: error instanceof Error ? error.message : String(error),
    });
    dispose();
  });

  return { dispose };
}

/**
 * 从 window.__case3dConfig 启动 Runtime。
 *
 * Host 把大型 Bundle 拆成独立脚本文件后，入口文档只写轻量配置：
 * 两个 script 按序执行，Bundle 定义 createRuntime，再由这里用 window 上的配置启动。
 * 保留 createRuntime(config) 供测试与内联回退路径直接调用。
 */
function bootstrap() {
  const config = window.__case3dConfig;
  if (!config) throw new Error('case-3d runtime config missing');
  return createRuntime(config);
}

window.Case3dViewerRuntime = { createRuntime, bootstrap };
