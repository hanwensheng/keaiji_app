import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { ViewStyle } from 'react-native';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api';
import {
  getModelCacheReadAccessUri,
  refreshCachedModelUri,
  resolveCachedModelUri,
} from '@/features/app-cache/model-cache';

import { loadPhoneCaseViewerBundleSource } from './phone-case-model-viewer';

export type PhoneCaseEffectStageModel = {
  key: string;
  modelUrl: string;
  modelFallbackUrl?: string;
};

type PhoneCaseEffectStageViewerProps = {
  models: PhoneCaseEffectStageModel[];
  activeIndex: number;
  onDoublePressCenter?: () => void;
  style?: ViewStyle;
};

const STAGE_MODEL_CACHE_RESOLVE_TIMEOUT_MS = 10000;

function serialize(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallbackValue: T) {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => {
      resolve(fallbackValue);
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallbackValue);
      }
    );
  });
}

function buildEffectStageHtml(params: {
  models: PhoneCaseEffectStageModel[];
  activeIndex: number;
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
      background: #000000;
      touch-action: none;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    canvas {
      display: block;
    }
  </style>
</head>
<body>
  <div id="root"></div>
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

    const { THREE, FBXLoader, GLTFLoader, OBJLoader, OrbitControls, STLLoader } = window.PhoneCaseViewerRuntime;
    const root = document.getElementById('root');
    const scene = new THREE.Scene();
    const gridScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    const controls = new OrbitControls(camera, renderer.domElement);
    const loadedModels = new Array(config.models.length).fill(null);
    const loadingModelPromises = new Map();
    let activeIndex = Math.max(0, Math.min(Number(config.activeIndex || 0), Math.max(config.models.length - 1, 0)));
    let resizeObserver = null;
    let groundGrid = null;
    let lastTapAt = 0;
    let lastDoublePressNotifiedAt = 0;
    let sceneRadius = 2;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(1, 1, false);
    renderer.setClearColor(0x000000, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;
    renderer.physicallyCorrectLights = true;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    root.appendChild(renderer.domElement);

    scene.background = null;
    gridScene.background = new THREE.Color(0x000000);
    scene.add(new THREE.AmbientLight(0xffffff, 0.12));
    scene.add(new THREE.HemisphereLight(0xdde3ea, 0x4c535f, 0.34));
    const keyLight = new THREE.DirectionalLight(0xfff8f0, 0.56);
    keyLight.position.set(3.6, 4.8, 5.6);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xedf2f8, 0.20);
    fillLight.position.set(-4.2, 2.4, 3.2);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.16);
    rimLight.position.set(0.2, 4.4, -5.8);
    scene.add(rimLight);

    controls.enableDamping = true;
    controls.dampingFactor = 0.18;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.rotateSpeed = 1.15;
    controls.minPolarAngle = Math.PI / 2 - Math.PI / 5;
    controls.maxPolarAngle = Math.PI / 2 + Math.PI / 5;
    controls.minAzimuthAngle = -Math.PI / 2.2;
    controls.maxAzimuthAngle = Math.PI / 2.2;

    function notifyDoublePress() {
      const now = Date.now();
      if (now - lastDoublePressNotifiedAt < 450) {
        return;
      }
      lastDoublePressNotifiedAt = now;
      postViewerMessage('viewer:double-press', {});
    }

    renderer.domElement.addEventListener('dblclick', notifyDoublePress);
    renderer.domElement.addEventListener('touchend', () => {
      const now = Date.now();
      if (now - lastTapAt <= 320) {
        notifyDoublePress();
        lastTapAt = 0;
        return;
      }
      lastTapAt = now;
    });

    function wrapIndex(index, length) {
      if (length <= 0) {
        return 0;
      }
      return (index + length) % length;
    }

    function normalizeModelUrlExtension(url) {
      const urlText = String(url || '');
      const dataExtensionMatch = urlText.match(/^data:[^,]*(?:;model-ext=(glb|gltf|fbx|obj|stl))[^,]*,/i);

      if (dataExtensionMatch && dataExtensionMatch[1]) {
        return dataExtensionMatch[1].toLowerCase();
      }

      const normalized = urlText.split('?')[0].split('#')[0].toLowerCase();
      if (normalized.endsWith('.glb')) return 'gltf';
      if (normalized.endsWith('.gltf')) return 'gltf';
      if (normalized.endsWith('.fbx')) return 'fbx';
      if (normalized.endsWith('.obj')) return 'obj';
      if (normalized.endsWith('.stl')) return 'stl';
      return 'gltf';
    }

    function createModelLoader(extension) {
      if (extension === 'fbx') return new FBXLoader();
      if (extension === 'obj') return new OBJLoader();
      if (extension === 'stl') return new STLLoader();
      return new GLTFLoader();
    }

    function isDataModelUrl(url) {
      return String(url || '').startsWith('data:');
    }

    function dataUrlToArrayBuffer(url) {
      const commaIndex = String(url || '').indexOf(',');
      if (commaIndex < 0) {
        throw new Error('invalid data model url');
      }
      const metadata = url.slice(0, commaIndex);
      const payload = url.slice(commaIndex + 1);

      if (!metadata.includes(';base64')) {
        const decoded = decodeURIComponent(payload);
        const buffer = new ArrayBuffer(decoded.length);
        const view = new Uint8Array(buffer);
        for (let index = 0; index < decoded.length; index += 1) {
          view[index] = decoded.charCodeAt(index) & 0xff;
        }
        return buffer;
      }

      const binary = atob(payload);
      const buffer = new ArrayBuffer(binary.length);
      const view = new Uint8Array(buffer);
      for (let index = 0; index < binary.length; index += 1) {
        view[index] = binary.charCodeAt(index);
      }
      return buffer;
    }

    function dataUrlToText(url) {
      const commaIndex = String(url || '').indexOf(',');
      if (commaIndex < 0) {
        throw new Error('invalid data model url');
      }
      const metadata = url.slice(0, commaIndex);
      const payload = url.slice(commaIndex + 1);
      return metadata.includes(';base64') ? atob(payload) : decodeURIComponent(payload);
    }

    function parseModelFromArrayBuffer(loader, extension, url, buffer, onLoad, onError) {
      try {
        if (extension === 'gltf' || extension === 'glb') {
          loader.parse(buffer, '', onLoad, onError);
          return;
        }

        if (extension === 'obj') {
          onLoad(loader.parse(dataUrlToText(url)));
          return;
        }

        onLoad(loader.parse(buffer, ''));
      } catch (error) {
        onError(error);
      }
    }

    function loadModelAsset(url, fallbackUrl, extension, onLoad, onError) {
      const loader = createModelLoader(extension);
      let didFallback = false;

      function fail(error) {
        if (!didFallback && fallbackUrl && fallbackUrl !== url) {
          didFallback = true;
          const fallbackExtension = normalizeModelUrlExtension(fallbackUrl);
          loadModelAsset(fallbackUrl, '', fallbackExtension, onLoad, onError);
          return;
        }

        onError(error);
      }

      if (isDataModelUrl(url)) {
        try {
          parseModelFromArrayBuffer(loader, extension, url, dataUrlToArrayBuffer(url), onLoad, fail);
        } catch (error) {
          fail(error);
        }
        return;
      }

      loader.load(url, onLoad, undefined, fail);
    }

    function normalizeLoadedModel(extension, loaded) {
      if (!loaded) return null;
      if (extension === 'gltf') return loaded.scene || loaded;
      if (extension === 'fbx' || extension === 'obj') return loaded;
      if (extension === 'stl') {
        return new THREE.Mesh(
          loaded,
          new THREE.MeshStandardMaterial({ color: 0xf3f3f3, metalness: 0.08, roughness: 0.78 })
        );
      }
      return loaded.scene || loaded;
    }

    function tuneMaterial(node) {
      if (!node.isMesh || !node.material) {
        return;
      }
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material || typeof material !== 'object') {
          continue;
        }
        if (material.specularColor && typeof material.specularColor.r === 'number') {
          material.specularColor.r = Math.min(material.specularColor.r, 1);
          material.specularColor.g = Math.min(material.specularColor.g, 1);
          material.specularColor.b = Math.min(material.specularColor.b, 1);
        }
        if (typeof material.envMapIntensity === 'number') {
          material.envMapIntensity = Math.min(Math.max(material.envMapIntensity, 0.55), 1.1);
        }
        material.needsUpdate = true;
      }
    }

    function prepareModel(model) {
      model.traverse(tuneMaterial);
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.sub(center);
      const centeredBox = new THREE.Box3().setFromObject(model);
      const size = centeredBox.getSize(new THREE.Vector3());
      const maxDimension = Math.max(size.x, size.y, size.z, 1);
      model.userData.baseRadius = maxDimension;
      model.userData.minY = centeredBox.min.y;
      return model;
    }

    function disposeGroundGrid() {
      if (!groundGrid) return;
      gridScene.remove(groundGrid);
      groundGrid.geometry && groundGrid.geometry.dispose();
      const materials = Array.isArray(groundGrid.material) ? groundGrid.material : [groundGrid.material];
      for (const material of materials) {
        material.dispose();
      }
      groundGrid = null;
    }

    function createGroundGrid() {
      disposeGroundGrid();
      const activeItem = loadedModels[activeIndex] || loadedModels.find(Boolean);

      if (!activeItem) {
        return;
      }

      const minY = activeItem.model.userData.minY || 0;
      const maxRadius = activeItem.model.userData.baseRadius || 1;
      const gridY = minY - maxRadius * 0.16;
      const gridSize = maxRadius * 5.2;
      const divisions = Math.max(28, Math.min(64, Math.round(maxRadius * 24)));
      groundGrid = new THREE.GridHelper(gridSize, divisions, 0xffffff, 0xffffff);
      groundGrid.position.set(0, gridY, -maxRadius * 0.42);
      groundGrid.renderOrder = -20;
      groundGrid.userData.hideBelowY = gridY + maxRadius * 0.05;
      const materials = Array.isArray(groundGrid.material) ? groundGrid.material : [groundGrid.material];
      for (const material of materials) {
        material.transparent = true;
        material.opacity = 0.42;
        material.depthWrite = false;
        material.depthTest = true;
        material.toneMapped = false;
      }
      gridScene.add(groundGrid);
      updateGroundGridVisibility();
    }

    function updateGroundGridVisibility() {
      if (!groundGrid) {
        return;
      }

      const hideBelowY =
        typeof groundGrid.userData.hideBelowY === 'number' ? groundGrid.userData.hideBelowY : groundGrid.position.y;
      groundGrid.visible = camera.position.y > hideBelowY;
    }

    function resize() {
      const width = root.clientWidth || 1;
      const height = root.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      frameStage();
    }

    function frameStage() {
      if (!loadedModels.some(Boolean)) {
        return;
      }
      const verticalFov = (camera.fov * Math.PI) / 180;
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
      const fitHeightDistance = sceneRadius * 2.0 / (2 * Math.tan(verticalFov / 2));
      const fitWidthDistance = sceneRadius * 2.55 / (2 * Math.tan(horizontalFov / 2));
      const distance = Math.max(fitHeightDistance, fitWidthDistance, sceneRadius * 3.2, 1.6);
      camera.position.set(0, sceneRadius * 0.05, distance * 1.02);
      camera.near = Math.max(distance / 100, 0.01);
      camera.far = distance * 100;
      camera.updateProjectionMatrix();
      controls.target.set(0, sceneRadius * 0.02, 0);
      controls.update();
      controls.saveState();
      updateGroundGridVisibility();
    }

    function updateLayout(immediate) {
      const length = config.models.length;
      if (!length) {
        return;
      }
      const previousIndex = wrapIndex(activeIndex - 1, length);
      const nextIndex = wrapIndex(activeIndex + 1, length);
      const maxRadius = loadedModels.reduce((current, item) => {
        if (!item) {
          return current;
        }

        return Math.max(current, item.model.userData.baseRadius || 1);
      }, 1);
      sceneRadius = maxRadius;
      const sideOffset = maxRadius * 0.68;
      const sideScale = length === 1 ? 0 : 0.68;

      for (let i = 0; i < length; i += 1) {
        const item = loadedModels[i];
        if (!item) {
          continue;
        }
        let targetX = 0;
        let targetScale = 0;
        let targetOpacity = 0;
        let targetZ = 0;

        if (i === activeIndex) {
          targetScale = 1;
          targetOpacity = 1;
          targetZ = 0;
        } else if (length > 1 && i === previousIndex) {
          targetX = -sideOffset;
          targetScale = sideScale;
          targetOpacity = 0.92;
          targetZ = -maxRadius * 0.26;
        } else if (length > 1 && i === nextIndex) {
          targetX = sideOffset;
          targetScale = sideScale;
          targetOpacity = 0.92;
          targetZ = -maxRadius * 0.26;
        }

        item.target = { x: targetX, z: targetZ, scale: targetScale, opacity: targetOpacity };
        if (immediate) {
          item.model.position.x = targetX;
          item.model.position.z = targetZ;
          item.model.scale.setScalar(targetScale);
          item.opacity = targetOpacity;
          item.model.visible = targetOpacity > 0.01;
        }
      }

      createGroundGrid();
      frameStage();
    }

    function collectModelMaterials(model) {
      const materials = new Set();
      model.traverse((node) => {
        if (!node.isMesh || !node.material) {
          return;
        }

        const nodeMaterials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of nodeMaterials) {
          materials.add(material);
        }
      });

      return Array.from(materials);
    }

    function applyModelOpacity(item, opacity) {
      item.model.visible = opacity > 0.01;
      for (const material of item.materials) {
        material.transparent = opacity < 0.999 || material.userData.wasTransparent;
        material.opacity = opacity;
        material.needsUpdate = true;
      }
    }

    async function loadModel(item, index) {
      return new Promise((resolve, reject) => {
        const extension = normalizeModelUrlExtension(item.modelUrl);
        loadModelAsset(
          item.modelUrl,
          item.modelFallbackUrl,
          extension,
          (loaded) => {
            const model = normalizeLoadedModel(extension, loaded);
            if (!model) {
              reject(new Error('model normalize failed'));
              return;
            }
            prepareModel(model);
            model.visible = false;
            scene.add(model);
            const materials = collectModelMaterials(model);
            for (const material of materials) {
              material.userData.wasTransparent = Boolean(material.transparent);
            }
            resolve({ key: item.key, index, model, materials, target: { x: 0, z: 0, scale: 0, opacity: 0 }, opacity: 0 });
          },
          (error) => reject(error)
        );
      });
    }

    function loadModelAtIndex(index) {
      if (index < 0 || index >= config.models.length) {
        return Promise.resolve(null);
      }

      if (loadedModels[index]) {
        return Promise.resolve(loadedModels[index]);
      }

      if (loadingModelPromises.has(index)) {
        return loadingModelPromises.get(index);
      }

      const modelPromise = loadModel(config.models[index], index)
        .then((modelItem) => {
          loadedModels[index] = modelItem;
          return modelItem;
        })
        .finally(() => {
          loadingModelPromises.delete(index);
        });

      loadingModelPromises.set(index, modelPromise);

      return modelPromise;
    }

    function preloadNeighborModels() {
      const length = config.models.length;

      if (length <= 1) {
        return;
      }

      const neighborIndexes = [
        wrapIndex(activeIndex - 1, length),
        wrapIndex(activeIndex + 1, length),
      ];

      for (const index of neighborIndexes) {
        void loadModelAtIndex(index)
          .then(() => {
            updateLayout(true);
          })
          .catch((error) => {
            postViewerMessage('stage:model-error', {
              index,
              message: String(error && error.message ? error.message : error || 'load failed'),
            });
          });
      }
    }

    async function init() {
      try {
        await loadModelAtIndex(activeIndex);
        updateLayout(true);
        postViewerMessage('stage:loaded', { count: loadedModels.filter(Boolean).length });
        preloadNeighborModels();
      } catch (error) {
        postViewerMessage('stage:error', { message: String(error && error.message ? error.message : error || 'load failed') });
      }
    }

    function handleNativeMessage(event) {
      try {
        const message = JSON.parse(event.data || '{}');
        if (message.type === 'stage:set-active') {
          activeIndex = Math.max(0, Math.min(Number(message.activeIndex || 0), Math.max(loadedModels.length - 1, 0)));
          if (loadedModels[activeIndex]) {
            updateLayout(false);
            preloadNeighborModels();
            return;
          }

          void loadModelAtIndex(activeIndex)
            .then(() => {
              updateLayout(false);
              postViewerMessage('stage:loaded', { count: loadedModels.filter(Boolean).length });
              preloadNeighborModels();
            })
            .catch((error) => {
              postViewerMessage('stage:error', { message: String(error && error.message ? error.message : error || 'load failed') });
            });
        }
      } catch (error) {}
    }

    document.addEventListener('message', handleNativeMessage);
    window.addEventListener('message', handleNativeMessage);
    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(root);
    }
    resize();

    function renderFrame() {
      updateGroundGridVisibility();
      renderer.autoClear = true;
      renderer.render(gridScene, camera);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    }

    function animate() {
      requestAnimationFrame(animate);
      controls.update();
      for (const item of loadedModels) {
        if (!item) {
          continue;
        }

        const target = item.target;
        item.model.position.x += (target.x - item.model.position.x) * 0.16;
        item.model.position.z += (target.z - item.model.position.z) * 0.16;
        const nextScale = item.model.scale.x + (target.scale - item.model.scale.x) * 0.16;
        item.model.scale.setScalar(nextScale);
        item.opacity += (target.opacity - item.opacity) * 0.18;
        applyModelOpacity(item, item.opacity);
      }
      renderFrame();
    }

    init();
    animate();
    window.addEventListener('beforeunload', () => {
      disposeGroundGrid();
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

function PhoneCaseEffectStageViewerBase({
  models,
  activeIndex,
  onDoublePressCenter,
  style,
}: PhoneCaseEffectStageViewerProps) {
  const webViewRef = useRef<WebView>(null);
  const [viewerBundleSource, setViewerBundleSource] = useState<string>();
  const [modelUrlsReady, setModelUrlsReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [webViewRevision, setWebViewRevision] = useState(0);
  const latestActiveIndexRef = useRef(activeIndex);
  latestActiveIndexRef.current = activeIndex;
  const [resolvedModels, setResolvedModels] = useState(models);

  useEffect(() => {
    let mounted = true;

    loadPhoneCaseViewerBundleSource()
      .then((sourceText) => {
        if (mounted) {
          setViewerBundleSource(sourceText);
        }
      })
      .catch((error) => {
        if (mounted) {
          setViewerBundleSource('');
          debugLog(
            'phone-case-effect-stage-viewer',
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

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [models]);

  useEffect(() => {
    let cancelled = false;
    const initialActiveIndex = Math.max(0, Math.min(latestActiveIndexRef.current, Math.max(models.length - 1, 0)));
    setModelUrlsReady(false);

    async function resolveInitialModelUrl() {
      const nextModels = models.map((item) => ({
        ...item,
        modelFallbackUrl: item.modelUrl,
      }));
      const priorityIndexes = new Set([
        initialActiveIndex,
        (initialActiveIndex - 1 + nextModels.length) % nextModels.length,
        (initialActiveIndex + 1) % nextModels.length,
      ]);

      await Promise.all(
        nextModels.map(async (model, index) => {
          if (!model.modelUrl || !priorityIndexes.has(index)) {
            return;
          }

          const isActiveModel = index === initialActiveIndex;
          model.modelUrl =
            (await withTimeout(
              resolveCachedModelUri(model.modelUrl, {
                strategy: isActiveModel ? 'cache-first' : 'fast',
                priority: isActiveModel ? 'high' : 'normal',
              }),
              STAGE_MODEL_CACHE_RESOLVE_TIMEOUT_MS,
              model.modelUrl
            )) || model.modelUrl;
          debugLog('phone-case-effect-stage-viewer', 'resolved stage model url', {
            sourceUrl: model.modelFallbackUrl,
            resolvedUrl: model.modelUrl,
            cached: model.modelUrl.startsWith('file://'),
            active: isActiveModel,
          });
        })
      );

      if (!cancelled) {
        setResolvedModels(nextModels);
        setModelUrlsReady(true);
      }
    }

    void resolveInitialModelUrl();

    return () => {
      cancelled = true;
    };
  }, [models]);

  useEffect(() => {
    if (!viewerBundleSource || !loaded) {
      return;
    }

    webViewRef.current?.postMessage(
      JSON.stringify({
        type: 'stage:set-active',
        activeIndex,
      })
    );
  }, [activeIndex, loaded, viewerBundleSource]);

  const source = useMemo(
    () => {
      const initialActiveIndex = Math.max(
        0,
        Math.min(latestActiveIndexRef.current, Math.max(resolvedModels.length - 1, 0))
      );

      return {
        html: buildEffectStageHtml({
          models: resolvedModels,
          activeIndex: initialActiveIndex,
          viewerBundleSource: viewerBundleSource ?? '',
        }),
        baseUrl: getModelCacheReadAccessUri(),
      };
    },
    [resolvedModels, viewerBundleSource]
  );

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as { type?: string };

      if (payload.type === 'stage:loaded') {
        setLoaded(true);
        setFailed(false);
      }

      if (payload.type === 'stage:error') {
        setLoaded(false);
        setFailed(true);
      }

      if (payload.type === 'viewer:double-press') {
        onDoublePressCenter?.();
      }
    } catch {}
  };

  const handleRetryStageModel = () => {
    if (retrying) {
      return;
    }

    const nextActiveIndex = Math.max(0, Math.min(latestActiveIndexRef.current, Math.max(models.length - 1, 0)));
    const sourceModel = models[nextActiveIndex] ?? resolvedModels[nextActiveIndex];
    const sourceUrl = sourceModel?.modelFallbackUrl || sourceModel?.modelUrl;

    setRetrying(true);
    setLoaded(false);
    setFailed(false);

    const retryPromise =
      viewerBundleSource === ''
        ? loadPhoneCaseViewerBundleSource().then((sourceText) => {
            setViewerBundleSource(sourceText);
            return sourceUrl ?? '';
          })
        : refreshCachedModelUri(sourceUrl, 'high');

    void retryPromise
      .then((nextModelUrl) => {
        if (sourceUrl && nextModelUrl) {
          setResolvedModels((current) =>
            current.map((item, index) =>
              index === nextActiveIndex
                ? {
                    ...item,
                    modelUrl: nextModelUrl,
                    modelFallbackUrl: sourceUrl,
                  }
                : item
            )
          );
        }
        setModelUrlsReady(true);
        setWebViewRevision((current) => current + 1);
      })
      .catch((error) => {
        debugLog(
          'phone-case-effect-stage-viewer',
          'retry stage model failed',
          { message: error instanceof Error ? error.message : String(error) },
          'error'
        );
        setFailed(true);
      })
      .finally(() => {
        setRetrying(false);
      });
  };

  const renderRetryButton = () => (
    <Pressable
      accessibilityRole="button"
      disabled={retrying}
      onPress={handleRetryStageModel}
      style={{
        minWidth: 112,
        height: 38,
        borderRadius: 19,
        backgroundColor: 'rgba(255,255,255,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.28)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 14,
      }}>
      <Text style={{ color: 'rgba(255,255,255,0.86)', fontSize: 13, textAlign: 'center' }}>
        {retrying ? '重试中...' : '↻ 重试模型'}
      </Text>
    </Pressable>
  );

  if (!models.length || !viewerBundleSource || !modelUrlsReady) {
    return (
      <View style={[{ alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000' }, style]}>
        {viewerBundleSource === '' ? (
          renderRetryButton()
        ) : (
          <ActivityIndicator size="small" color="#FFFFFF" />
        )}
      </View>
    );
  }

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#000000' }, style]}>
      <WebView
        key={webViewRevision}
        ref={webViewRef}
        originWhitelist={['*']}
        source={source}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        allowingReadAccessToURL={getModelCacheReadAccessUri()}
        mixedContentMode="always"
        onMessage={handleMessage}
        onError={(event) => {
          setFailed(true);
          setLoaded(false);
          debugLog('phone-case-effect-stage-viewer', 'webview error', event.nativeEvent, 'error');
        }}
        scrollEnabled={false}
        bounces={false}
        containerStyle={{ backgroundColor: '#000000' }}
        style={{ flex: 1, backgroundColor: '#000000' }}
      />
      {!loaded ? (
        <View
          pointerEvents={failed ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#000000',
          }}>
          {failed ? (
            renderRetryButton()
          ) : (
            <ActivityIndicator size="small" color="#FFFFFF" />
          )}
        </View>
      ) : null}
    </View>
  );
}

export const PhoneCaseEffectStageViewer = memo(PhoneCaseEffectStageViewerBase);
