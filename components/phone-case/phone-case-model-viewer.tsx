import { memo, useEffect, useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import type { ViewStyle } from 'react-native';
import { ActivityIndicator, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api';
import { useDesignScale } from '@/hooks/use-design-scale';

type PhoneCaseModelViewerProps = {
  modelUrl: string;
  baseTextureUri?: string;
  backgroundTextureUri?: string;
  foregroundTextureUri?: string;
  allowZRotation?: boolean;
  style?: ViewStyle;
  onModelStateChange?: (state: 'loading' | 'loaded' | 'failed') => void;
};

// Metro assets are still loaded through require in React Native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const VIEWER_BUNDLE_ASSET = require('@/assets/phone-case-viewer/phone-case-viewer.bundle');
let viewerBundleSourcePromise: Promise<string> | null = null;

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

function buildModelHtml(params: {
  modelUrl: string;
  baseTextureUri?: string;
  backgroundTextureUri?: string;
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
      background: #101010;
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
      color: rgba(255,255,255,0.72);
      font-size: 13px;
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
    renderer.setClearColor(0x101010, 1);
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
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.rotateSpeed = 0.8;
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
            postViewerMessage('texture:loaded', { uri });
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

    function applyTexture(node, texture, transparent) {
      if (!node.isMesh || !texture || !node.material) {
        return;
      }

      const material = Array.isArray(node.material) ? node.material[0] : node.material;
      const nextMaterial = material.clone();
      nextMaterial.map = texture;
      nextMaterial.needsUpdate = true;

      if (transparent) {
        nextMaterial.transparent = true;
        nextMaterial.alphaTest = 0.01;
        nextMaterial.depthWrite = false;
      }

      node.material = nextMaterial;
    }

    function frameObject(object) {
      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const verticalFov = (camera.fov * Math.PI) / 180;
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
      const fitHeightDistance = size.y / (2 * Math.tan(verticalFov / 2));
      const fitWidthDistance = size.x / (2 * Math.tan(horizontalFov / 2));
      const fitDepthDistance = size.z * 1.8;
      const distance = Math.max(fitHeightDistance, fitWidthDistance, fitDepthDistance, 1) * 1.75;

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

    async function init() {
      setStatus('贴图加载中...');
      const [baseTexture, backgroundTexture, foregroundTexture] = await Promise.all([
        loadTexture(config.baseTextureUri),
        loadTexture(config.backgroundTextureUri),
        loadTexture(config.foregroundTextureUri),
      ]);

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
              applyTexture(node, baseTexture, false);
              appliedBase = Boolean(baseTexture);
            }

            if (name === 'background') {
              applyTexture(node, backgroundTexture, true);
              appliedBackground = Boolean(backgroundTexture);
            }

            if (name === 'foreground') {
              applyTexture(node, foregroundTexture, true);
              appliedForeground = Boolean(foregroundTexture);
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
            hasForegroundTexture: Boolean(foregroundTexture)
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
    });
  </script>
</body>
</html>`;
}

function PhoneCaseModelViewerBase({
  modelUrl,
  baseTextureUri,
  backgroundTextureUri,
  foregroundTextureUri,
  allowZRotation = false,
  style,
  onModelStateChange,
}: PhoneCaseModelViewerProps) {
  const { scaleSize } = useDesignScale();
  const [viewerBundleSource, setViewerBundleSource] = useState<string>();
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const [loadingText, setLoadingText] = useState('模型加载中...');

  useEffect(() => {
    debugLog('phone-case-viewer', 'props', {
      modelUrl,
      baseTextureUri,
      backgroundTextureUri,
      foregroundTextureUri,
      allowZRotation,
    });
  }, [allowZRotation, backgroundTextureUri, baseTextureUri, foregroundTextureUri, modelUrl]);

  useEffect(() => {
    setModelReady(false);
    setModelFailed(false);
    setLoadingText('模型加载中...');
    onModelStateChange?.('loading');
  }, [allowZRotation, backgroundTextureUri, baseTextureUri, foregroundTextureUri, modelUrl, onModelStateChange]);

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
        baseTextureUri,
        backgroundTextureUri,
        foregroundTextureUri,
        allowZRotation,
        viewerBundleSource: viewerBundleSource ?? '',
      }),
      baseUrl: '',
    }),
    [allowZRotation, backgroundTextureUri, baseTextureUri, foregroundTextureUri, modelUrl, viewerBundleSource]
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

  if (!modelUrl) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#101010',
          },
          style,
        ]}>
        <Text style={{ color: '#FFFFFF', fontSize: scaleSize(13) }}>暂无模型</Text>
      </View>
    );
  }

  if (viewerBundleSource === undefined) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#101010',
          },
          style,
        ]}>
        <Text style={{ color: '#FFFFFF', fontSize: scaleSize(13) }}>渲染器加载中...</Text>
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
            backgroundColor: '#101010',
          },
          style,
        ]}>
        <Text style={{ color: '#FFFFFF', fontSize: scaleSize(13) }}>渲染器加载失败</Text>
      </View>
    );
  }

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#101010' }, style]}>
      <WebView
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
          setModelFailed(true);
          setModelReady(false);
          setLoadingText('模型加载失败');
          onModelStateChange?.('failed');
          debugLog('phone-case-viewer', 'webview http error', event.nativeEvent, 'error');
        }}
        scrollEnabled={false}
        bounces={false}
        containerStyle={{ backgroundColor: '#101010' }}
        style={{ flex: 1, backgroundColor: '#101010' }}
      />
      {!modelReady ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(16,16,16,0.72)',
            paddingHorizontal: scaleSize(20),
          }}>
          {!modelFailed ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
          <Text
            style={{
              marginTop: scaleSize(10),
              color: '#FFFFFF',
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
