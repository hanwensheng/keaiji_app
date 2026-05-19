import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import type { ViewStyle } from 'react-native';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import Svg, { Path } from 'react-native-svg';

import { debugLog } from '@/api';
import { useDesignScale } from '@/hooks/use-design-scale';

type PhoneCaseModelViewerProps = {
  modelUrl: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  allowZRotation?: boolean;
  style?: ViewStyle;
  onModelStateChange?: (state: 'loading' | 'loaded' | 'failed') => void;
};

type ViewerCommand = 'reset' | 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out';
type ViewerControlIconProps = {
  command: ViewerCommand;
  size: number;
  color?: string;
};

// Metro assets are still loaded through require in React Native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const VIEWER_BUNDLE_ASSET = require('@/assets/phone-case-viewer/phone-case-viewer.bundle');
let viewerBundleSourcePromise: Promise<string> | null = null;
const textureDataUriCache = new Map<string, Promise<string | undefined>>();

function ViewerControlIcon({ command, size, color = '#222222' }: ViewerControlIconProps) {
  if (command === 'reset') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M6.2 8.4C7.5 5.9 10.2 4.5 13 5C16.9 5.7 19.2 9.6 17.9 13.3C16.8 16.4 13.5 18.1 10.4 17.2C8.9 16.8 7.7 15.9 6.9 14.7"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <Path
          d="M6.1 5.3V8.6H9.4"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  if (command === 'rotate-left' || command === 'rotate-right') {
    const scaleX = command === 'rotate-left' ? 1 : -1;

    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M8 8.2C9.1 7.4 10.5 7 12 7C15.9 7 19 9.2 19 12C19 14.8 15.9 17 12 17C8.1 17 5 14.8 5 12C5 10.8 5.6 9.7 6.6 8.9"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          transform={`translate(12 0) scale(${scaleX} 1) translate(-12 0)`}
        />
        <Path
          d="M8.1 5.8V8.9H5"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          transform={`translate(12 0) scale(${scaleX} 1) translate(-12 0)`}
        />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 12H18"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      {command === 'zoom-in' ? (
        <Path
          d="M12 6V18"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      ) : null}
    </Svg>
  );
}

async function loadViewerBundleSource() {
  if (!viewerBundleSourcePromise) {
    viewerBundleSourcePromise = (async () => {
      const asset = Asset.fromModule(VIEWER_BUNDLE_ASSET);
      await asset.downloadAsync();
      const file = new File(asset.localUri ?? asset.uri);
      return file.text();
    })();
  }

  return viewerBundleSourcePromise;
}

function serialize(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function resolveTextureMimeType(uri: string) {
  const normalized = uri.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';

  if (normalized.endsWith('.jpg') || normalized.endsWith('.jpeg')) {
    return 'image/jpeg';
  }

  if (normalized.endsWith('.webp')) {
    return 'image/webp';
  }

  return 'image/png';
}

async function fetchTextureAsDataUri(uri: string) {
  const response = await fetch(uri);

  if (!response.ok) {
    throw new Error(`texture request failed: ${response.status}`);
  }

  const blob = await response.blob();

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }

      reject(new Error('texture blob read failed'));
    };
    reader.onerror = () => {
      reject(new Error('texture blob read failed'));
    };
    reader.readAsDataURL(blob);
  });
}

function buildModelHtml(params: {
  modelUrl: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  allowZRotation: boolean;
  viewerBundleSource: string;
}) {
  const { viewerBundleSource, ...viewerConfig } = params;
  const payload = serialize(viewerConfig);

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <style>
    html, body, #root {
      width: 100%;
      height: 100%;
      margin: 0;
      overflow: hidden;
      background: #FFFFFF;
      touch-action: none;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #root {
      position: relative;
    }
    #status {
      position: absolute;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
      color: rgba(34,34,34,0.72);
      font-size: 13px;
      text-align: center;
      pointer-events: none;
    }
    canvas {
      display: block;
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="status"></div>
  <script>
${viewerBundleSource}
  </script>
  <script>
    const config = ${payload};
    function postViewerMessage(type, payload) {
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
      } catch (error) {}
    }
    function setStatus(text) {
      status.textContent = text;
      postViewerMessage('status', { text });
    }
    const { THREE, GLTFLoader, OrbitControls } = window.PhoneCaseViewerRuntime;
    const root = document.getElementById('root');
    const status = document.getElementById('status');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    const textureLoader = new THREE.TextureLoader();
    let currentModel = null;
    let resizeObserver = null;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xffffff, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    root.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xdedede, 2.4));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(3, 4, 5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 1.2);
    fillLight.position.set(-3, 2, 2);
    scene.add(fillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.18;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.rotateSpeed = 1.45;
    controls.zoomSpeed = 1.65;
    controls.minDistance = 0.1;
    controls.maxDistance = 100;
    controls.minPolarAngle = config.allowZRotation ? 0.1 : Math.PI / 2;
    controls.maxPolarAngle = config.allowZRotation ? Math.PI - 0.1 : Math.PI / 2;

    function resize() {
      const width = root.clientWidth || 1;
      const height = root.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      if (currentModel) {
        frameObject(currentModel);
      }
    }

    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        resize();
      });
      resizeObserver.observe(root);
    }
    resize();

    function loadTexture(uri) {
      if (!uri) {
        return Promise.resolve(null);
      }

      return new Promise((resolve) => {
        postViewerMessage('texture:start', { uri });
        textureLoader.load(
          uri,
          (texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.flipY = false;
            texture.wrapS = THREE.ClampToEdgeWrapping;
            texture.wrapT = THREE.ClampToEdgeWrapping;
            postViewerMessage('texture:loaded', {
              uri,
              width: texture.image && texture.image.width,
              height: texture.image && texture.image.height
            });
            resolve(texture);
          },
          undefined,
          (error) => {
            postViewerMessage('texture:error', { uri, message: String(error && error.message ? error.message : error || 'load failed') });
            resolve(null);
          }
        );
      });
    }

    function getTextureImageSize(sourceTexture) {
      if (!sourceTexture || !sourceTexture.image) {
        return null;
      }

      const image = sourceTexture.image;
      const width = image.naturalWidth || image.videoWidth || image.width || 0;
      const height = image.naturalHeight || image.videoHeight || image.height || 0;

      if (!width || !height) {
        return null;
      }

      return { image, width, height };
    }

    function drawTextureIntoAtlas(context, sourceTexture, size, modelUvContentWidth) {
      const source = getTextureImageSize(sourceTexture);

      if (!source) {
        return null;
      }

      const { image, width, height } = source;
      const isSquareAtlas = Math.abs(width - height) <= 2;
      const sourceContentWidth = isSquareAtlas ? size * 0.5 : width;

      context.save();
      // The GLB's editable UV area is horizontally opposite to the editor canvas.
      // Flip only the phone-case content region and keep it inside the model UV island.
      context.translate(modelUvContentWidth, size);
      context.scale(-1, -1);
      context.drawImage(
        image,
        0,
        0,
        sourceContentWidth,
        height,
        0,
        0,
        modelUvContentWidth,
        size
      );
      context.restore();

      return {
        isSquareAtlas,
        sourceWidth: width,
        sourceHeight: height,
        sourceContentWidth,
      };
    }

    function createCanvasTexture(canvas) {
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.needsUpdate = true;

      return texture;
    }

    function createUvAtlasTexture(sourceTexture, type) {
      const source = getTextureImageSize(sourceTexture);

      if (!source) {
        return sourceTexture;
      }

      const { width, height } = source;
      const size = Math.max(width, height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');

      if (!context) {
        return sourceTexture;
      }

      const isSquareAtlas = Math.abs(width - height) <= 2;
      const modelUvContentWidth = size * 0.481;
      context.clearRect(0, 0, size, size);
      const atlasInfo = drawTextureIntoAtlas(context, sourceTexture, size, modelUvContentWidth);
      const texture = createCanvasTexture(canvas);

      postViewerMessage('texture:atlas', {
        type,
        isSquareAtlas,
        sourceWidth: width,
        sourceHeight: height,
        atlasWidth: size,
        atlasHeight: size,
        contentWidth: modelUvContentWidth,
        sourceContentWidth: atlasInfo && atlasInfo.sourceContentWidth
      });

      return texture;
    }

    function createCombinedDesignTexture(backgroundSourceTexture, foregroundSourceTexture, backgroundOpacity) {
      const backgroundSource = getTextureImageSize(backgroundSourceTexture);
      const foregroundSource = getTextureImageSize(foregroundSourceTexture);
      const primarySource = foregroundSource || backgroundSource;

      if (!primarySource) {
        return null;
      }

      const size = Math.max(primarySource.width, primarySource.height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');

      if (!context) {
        return null;
      }

      const modelUvContentWidth = size * 0.481;
      context.clearRect(0, 0, size, size);
      context.globalAlpha = Math.min(Math.max(Number(backgroundOpacity ?? 1), 0), 1);
      drawTextureIntoAtlas(context, backgroundSourceTexture, size, modelUvContentWidth);
      context.globalAlpha = 1;
      drawTextureIntoAtlas(context, foregroundSourceTexture, size, modelUvContentWidth);

      postViewerMessage('texture:combined-design', {
        atlasWidth: size,
        atlasHeight: size,
        contentWidth: modelUvContentWidth,
        hasBackground: Boolean(backgroundSource),
        hasForeground: Boolean(foregroundSource),
        backgroundOpacity: Math.min(Math.max(Number(backgroundOpacity ?? 1), 0), 1)
      });

      return createCanvasTexture(canvas);
    }

    function applyTexture(node, texture, transparent, renderOrder, side) {
      if (!node.isMesh || !texture || !node.material) {
        return;
      }

      const nextMaterial = new THREE.MeshBasicMaterial({
        map: texture,
        transparent,
        alphaTest: transparent ? 0.01 : 0,
        depthWrite: !transparent,
        depthTest: true,
        side,
        polygonOffset: transparent,
        polygonOffsetFactor: transparent ? -2 : 0,
        polygonOffsetUnits: transparent ? -2 : 0,
        toneMapped: false
      });
      nextMaterial.needsUpdate = true;

      if (transparent) {
        nextMaterial.transparent = true;
        nextMaterial.alphaTest = 0.01;
        nextMaterial.depthWrite = false;
        nextMaterial.depthTest = true;
      }

      node.renderOrder = renderOrder;
      node.material = nextMaterial;
    }

    function frameObject(object) {
      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const verticalFov = (camera.fov * Math.PI) / 180;
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
      const fitHeightDistance = size.y / (2 * Math.tan(verticalFov / 2));
      const fitWidthDistance = size.x / (2 * Math.tan(horizontalFov / 2));
      const fitDepthDistance = size.z * 1.8;
      const distance = Math.max(fitHeightDistance, fitWidthDistance, fitDepthDistance, 1) * 1.04;

      camera.position.set(0, 0, distance * 1.55);
      camera.near = Math.max(distance / 100, 0.01);
      camera.far = distance * 100;
      camera.updateProjectionMatrix();
      controls.target.set(0, 0, 0);
      controls.minDistance = Math.max(distance * 0.45, 0.1);
      controls.maxDistance = distance * 4;
      controls.update();
      controls.saveState();
    }

    function rotateCamera(delta) {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), delta);
      camera.position.copy(controls.target).add(offset);
      camera.updateProjectionMatrix();
      controls.update();
    }

    function zoomCamera(scale) {
      const offset = camera.position.clone().sub(controls.target);
      const nextDistance = Math.min(
        Math.max(offset.length() * scale, controls.minDistance),
        controls.maxDistance
      );
      offset.setLength(nextDistance);
      camera.position.copy(controls.target).add(offset);
      camera.updateProjectionMatrix();
      controls.update();
    }

    function runViewerCommand(command) {
      if (!currentModel) {
        return;
      }

      if (command === 'reset') {
        controls.reset();
        return;
      }

      if (command === 'rotate-left') {
        rotateCamera(-Math.PI / 8);
        return;
      }

      if (command === 'rotate-right') {
        rotateCamera(Math.PI / 8);
        return;
      }

      if (command === 'zoom-in') {
        zoomCamera(0.82);
        return;
      }

      if (command === 'zoom-out') {
        zoomCamera(1.18);
      }
    }

    function handleNativeMessage(event) {
      try {
        const message = JSON.parse(event.data || '{}');
        if (message.type === 'viewer:command') {
          runViewerCommand(message.command);
        }
      } catch (error) {}
    }

    document.addEventListener('message', handleNativeMessage);
    window.addEventListener('message', handleNativeMessage);

async function init() {
      setStatus('贴图加载中...');
      const [baseTexture, rawBackgroundTexture, rawForegroundTexture] = await Promise.all([
        loadTexture(config.caseMaterialTextureUri || config.baseTextureUri),
        loadTexture(config.backgroundTextureUri),
        loadTexture(config.foregroundTextureUri),
      ]);
      const backgroundTexture = createUvAtlasTexture(rawBackgroundTexture, 'background');
      const foregroundTexture = createUvAtlasTexture(rawForegroundTexture, 'foreground');
      const designTexture =
        createCombinedDesignTexture(
          rawBackgroundTexture,
          rawForegroundTexture,
          config.backgroundLayerOpacity
        ) ||
        foregroundTexture ||
        backgroundTexture;

      setStatus('模型加载中...');
      const loader = new GLTFLoader();
      loader.load(
        config.modelUrl,
        (gltf) => {
          const model = gltf.scene;
          currentModel = model;
          const modelBox = new THREE.Box3().setFromObject(model);
          const modelCenter = modelBox.getCenter(new THREE.Vector3());
          model.position.sub(modelCenter);
          const meshNames = [];
          let appliedBase = false;
          let appliedBackground = false;
          let appliedForeground = false;
          model.traverse((node) => {
            const name = String(node.name || '').trim().toLowerCase();
            if (node.isMesh) {
              meshNames.push(node.name || '');
            }

            if (name === 'base') {
              applyTexture(node, baseTexture, false, 10, THREE.FrontSide);
              appliedBase = Boolean(baseTexture);
            }

            if (name === 'background') {
              node.visible = !designTexture;
              if (!designTexture) {
                applyTexture(node, backgroundTexture, true, 20, THREE.FrontSide);
              }
              appliedBackground = Boolean(backgroundTexture);
            }

            if (name === 'foreground') {
              applyTexture(node, designTexture, true, 30, THREE.FrontSide);
              appliedForeground = Boolean(designTexture);
            }
          });

          scene.add(model);
          frameObject(model);
          status.style.display = 'none';
          postViewerMessage('model:loaded', {
            meshNames,
            appliedBase,
            appliedBackground,
            appliedForeground,
            hasBaseTexture: Boolean(baseTexture),
            hasBackgroundTexture: Boolean(backgroundTexture),
            hasForegroundTexture: Boolean(foregroundTexture),
            baseTextureSize: baseTexture && baseTexture.image
              ? { width: baseTexture.image.width, height: baseTexture.image.height }
              : null,
            backgroundTextureSize: backgroundTexture && backgroundTexture.image
              ? { width: backgroundTexture.image.width, height: backgroundTexture.image.height }
              : null,
            foregroundTextureSize: foregroundTexture && foregroundTexture.image
              ? { width: foregroundTexture.image.width, height: foregroundTexture.image.height }
              : null
          });
        },
        undefined,
        (error) => {
          setStatus('模型加载失败');
          postViewerMessage('model:error', { message: String(error && error.message ? error.message : error || 'load failed') });
        }
      );
    }

    function animate() {
      requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    }

    init();
    animate();
    window.addEventListener('beforeunload', () => {
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      document.removeEventListener('message', handleNativeMessage);
      window.removeEventListener('message', handleNativeMessage);
    });
  </script>
</body>
</html>`;
}

function PhoneCaseModelViewerBase({
  modelUrl,
  baseTextureUri,
  caseMaterialTextureUri,
  backgroundTextureUri,
  backgroundLayerOpacity = 1,
  foregroundTextureUri,
  allowZRotation = false,
  style,
  onModelStateChange,
}: PhoneCaseModelViewerProps) {
  const { scaleSize } = useDesignScale();
  const webViewRef = useRef<WebView>(null);
  const [viewerBundleSource, setViewerBundleSource] = useState<string>();
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const [loadingText, setLoadingText] = useState('模型加载中...');
  const [texturesReady, setTexturesReady] = useState(false);
  const [resolvedTextures, setResolvedTextures] = useState<{
    baseTextureUri?: string;
    caseMaterialTextureUri?: string;
    backgroundTextureUri?: string;
    backgroundLayerOpacity?: number;
    foregroundTextureUri?: string;
  }>({});

  const resolveTextureForWebView = (uri?: string) => {
    if (!uri || uri.startsWith('data:')) {
      return uri;
    }

    if (!textureDataUriCache.has(uri)) {
      textureDataUriCache.set(
        uri,
        (async () => {
          if (/^https?:\/\//i.test(uri)) {
            return fetchTextureAsDataUri(uri);
          }

          const file = new File(uri);
          const base64 = await file.base64();

          return `data:${resolveTextureMimeType(uri)};base64,${base64}`;
        })()
      );
    }

    return textureDataUriCache.get(uri);
  };

  useEffect(() => {
    debugLog('phone-case-viewer', 'props', {
      modelUrl,
      baseTextureUri,
      caseMaterialTextureUri,
      backgroundTextureUri,
      backgroundLayerOpacity,
      foregroundTextureUri,
      allowZRotation,
    });
  }, [
    allowZRotation,
    backgroundTextureUri,
    backgroundLayerOpacity,
    baseTextureUri,
    caseMaterialTextureUri,
    foregroundTextureUri,
    modelUrl,
  ]);

  useEffect(() => {
    let cancelled = false;
    setTexturesReady(false);

    Promise.all([
      resolveTextureForWebView(baseTextureUri),
      resolveTextureForWebView(caseMaterialTextureUri),
      resolveTextureForWebView(backgroundTextureUri),
      resolveTextureForWebView(foregroundTextureUri),
    ])
      .then(([nextBaseTextureUri, nextCaseMaterialTextureUri, nextBackgroundTextureUri, nextForegroundTextureUri]) => {
        if (cancelled) {
          return;
        }

        setResolvedTextures({
          baseTextureUri: nextBaseTextureUri,
          caseMaterialTextureUri: nextCaseMaterialTextureUri,
          backgroundTextureUri: nextBackgroundTextureUri,
          backgroundLayerOpacity,
          foregroundTextureUri: nextForegroundTextureUri,
        });
        setTexturesReady(true);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        debugLog(
          'phone-case-viewer',
          'texture uri resolve failed',
          { message: error instanceof Error ? error.message : String(error) },
          'error'
        );
        setResolvedTextures({
          baseTextureUri,
          caseMaterialTextureUri,
          backgroundTextureUri,
          backgroundLayerOpacity,
          foregroundTextureUri,
        });
        setTexturesReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [baseTextureUri, caseMaterialTextureUri, backgroundTextureUri, backgroundLayerOpacity, foregroundTextureUri]);

  useEffect(() => {
    setModelReady(false);
    setModelFailed(false);
    setLoadingText('模型加载中...');
    onModelStateChange?.('loading');
  }, [
    allowZRotation,
    backgroundTextureUri,
    baseTextureUri,
    caseMaterialTextureUri,
    foregroundTextureUri,
    modelUrl,
    onModelStateChange,
  ]);

  useEffect(() => {
    let mounted = true;

    loadViewerBundleSource()
      .then((sourceText) => {
        if (mounted) {
          setViewerBundleSource(sourceText);
          debugLog('phone-case-viewer', 'bundle loaded', { length: sourceText.length });
        }
      })
      .catch((error) => {
        if (mounted) {
          setViewerBundleSource('');
          debugLog(
            'phone-case-viewer',
            'bundle load failed',
            { message: error instanceof Error ? error.message : String(error) },
            'error'
          );
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const source = useMemo(
    () => ({
      html: buildModelHtml({
        modelUrl,
        baseTextureUri: resolvedTextures.baseTextureUri,
        caseMaterialTextureUri: resolvedTextures.caseMaterialTextureUri,
        backgroundTextureUri: resolvedTextures.backgroundTextureUri,
        backgroundLayerOpacity: resolvedTextures.backgroundLayerOpacity,
        foregroundTextureUri: resolvedTextures.foregroundTextureUri,
        allowZRotation,
        viewerBundleSource: viewerBundleSource ?? '',
      }),
      baseUrl: '',
    }),
    [
      allowZRotation,
      modelUrl,
      resolvedTextures.backgroundTextureUri,
      resolvedTextures.backgroundLayerOpacity,
      resolvedTextures.baseTextureUri,
      resolvedTextures.caseMaterialTextureUri,
      resolvedTextures.foregroundTextureUri,
      viewerBundleSource,
    ]
  );

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        payload?: { text?: string; message?: string };
      };
      debugLog('phone-case-viewer', 'webview message', payload);

      if (payload.type === 'status') {
        setLoadingText(payload.payload?.text || '模型加载中...');
      }

      if (payload.type === 'model:loaded') {
        setModelReady(true);
        setModelFailed(false);
        onModelStateChange?.('loaded');
      }

      if (payload.type === 'model:error') {
        setModelReady(false);
        setModelFailed(true);
        setLoadingText(payload.payload?.message || '模型加载失败');
        onModelStateChange?.('failed');
      }
    } catch {
      debugLog('phone-case-viewer', 'webview message', event.nativeEvent.data);
    }
  };

  const sendViewerCommand = useCallback((command: ViewerCommand) => {
    webViewRef.current?.postMessage(JSON.stringify({ type: 'viewer:command', command }));
  }, []);

  const controlButtons: Array<{ label: string; command: ViewerCommand }> = [
    { label: '复位', command: 'reset' },
    { label: '左转', command: 'rotate-left' },
    { label: '右转', command: 'rotate-right' },
    { label: '放大', command: 'zoom-in' },
    { label: '缩小', command: 'zoom-out' },
  ];

  if (!modelUrl) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#FFFFFF',
          },
          style,
        ]}>
        <Text style={{ color: '#222222', fontSize: scaleSize(13), textAlign: 'center' }}>暂无模型</Text>
      </View>
    );
  }

  if (viewerBundleSource === undefined || !texturesReady) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#FFFFFF',
          },
          style,
        ]}>
        <Text style={{ color: '#222222', fontSize: scaleSize(13), textAlign: 'center' }}>
          {!texturesReady ? '贴图准备中...' : '渲染器加载中...'}
        </Text>
      </View>
    );
  }

  if (!viewerBundleSource) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#FFFFFF',
          },
          style,
        ]}>
        <Text style={{ color: '#222222', fontSize: scaleSize(13), textAlign: 'center' }}>
          渲染器加载失败
        </Text>
      </View>
    );
  }

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#FFFFFF' }, style]}>
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={source}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        mixedContentMode="always"
        onMessage={handleMessage}
        onError={(event) => {
          setModelFailed(true);
          setModelReady(false);
          setLoadingText('模型加载失败');
          onModelStateChange?.('failed');
          debugLog('phone-case-viewer', 'webview error', event.nativeEvent, 'error');
        }}
        onHttpError={(event) => {
          debugLog('phone-case-viewer', 'webview http error', event.nativeEvent, 'error');
        }}
        scrollEnabled={false}
        bounces={false}
        containerStyle={{ backgroundColor: '#FFFFFF' }}
        style={{ flex: 1, backgroundColor: '#FFFFFF' }}
      />
      {modelReady ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: scaleSize(12),
            alignItems: 'center',
            paddingHorizontal: scaleSize(12),
          }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              columnGap: scaleSize(8),
              paddingHorizontal: scaleSize(10),
              paddingVertical: scaleSize(8),
              borderRadius: scaleSize(24),
              backgroundColor: 'rgba(255,255,255,0.92)',
              shadowColor: '#000000',
              shadowOffset: { width: 0, height: scaleSize(4) },
              shadowOpacity: 0.12,
              shadowRadius: scaleSize(12),
              elevation: 6,
            }}>
            {controlButtons.map((item) => (
              <Pressable
                key={item.command}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => sendViewerCommand(item.command)}
                hitSlop={scaleSize(8)}
                style={({ pressed }) => ({
                  width: scaleSize(34),
                  height: scaleSize(34),
                  borderRadius: scaleSize(17),
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? '#EDEDED' : '#F7F7F7',
                })}>
                <ViewerControlIcon command={item.command} size={scaleSize(20)} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {!modelReady ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(255,255,255,0.72)',
            paddingHorizontal: scaleSize(20),
          }}>
          {!modelFailed ? <ActivityIndicator size="small" color="#222222" /> : null}
          <Text
            style={{
              marginTop: scaleSize(10),
              color: '#222222',
              fontSize: scaleSize(13),
              textAlign: 'center',
            }}>
            {modelFailed ? '模型加载失败，请稍后重试' : loadingText}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export const PhoneCaseModelViewer = memo(PhoneCaseModelViewerBase);
