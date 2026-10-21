/** 手动设备像素探针：仅由临时开发路由挂载，不接入正式路由或草稿仓储。 */
import { useEffect, useRef, useState } from 'react';
import { View, Text, Button, Platform, PixelRatio } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { DiyEditorCanvas } from '@/components/diy-canvas/canvas';
import { DiyCanvasSvgLayers } from '@/components/diy-canvas/canvas-svg-layers';
import { getDiyFlippedImageVariantKey, resolveDiyFlippedImageUri } from '@/features/diy/image/flipped-image-cache';
import { retainDiyCanvasVariants } from '@/features/diy/image/canvas-variant-cache';
import type { DiyElement, DiyScene } from '@/features/diy/document/types';
import fixtures from './device-export-fixtures.json';

async function createAuditAssets() {
  const dir = new Directory(Paths.cache, 'diy-canvas-audit');
  dir.create({ idempotent: true, intermediates: true });
  const assetUriMap = Object.fromEntries(fixtures.map((base64, index) => {
    const file = new File(dir, 'fixture-' + index + '.png');
    file.write(base64, { encoding: 'base64' });
    return ['a' + index, file.uri];
  }));
  // 可见画布使用烘焙镜像预览，原图导出使用 SVG 负缩放；两者必须直接对照。
  const flippedAssetUriMap: Record<string, string> = {};
  for (const uri of Object.values(assetUriMap)) {
    for (const [flipX, flipY] of [[true, false], [false, true], [true, true]]) {
      flippedAssetUriMap[getDiyFlippedImageVariantKey(uri, flipX, flipY)] =
        await resolveDiyFlippedImageUri(uri, flipX, flipY);
    }
  }
  return { dir, assetUriMap, flippedAssetUriMap };
}
const base = { name: 'audit', scene: 'background', opacity: 1, locked: false,
  visible: true, createdAt: '2026-10-20', updatedAt: '2026-10-20' } as const;
const pic = (id: string, x: number, y: number, options = {}) => ({ ...base, id,
  type: 'image', assetId: 'a0', contentMode: 'contain', outlineWidth: 3, outlineColor: '#f59b12',
  transform: { x, y, width: 65, height: 95, rotation: 0 }, ...options }) as DiyElement;
const text = { ...base, id: 'text', type: 'text', text: ['壳爱记', 'Ab 123'].join(String.fromCharCode(10)), color: '#c31645',
  fontSize: 22, fontWeight: '400', fontPresetKey: 'default', fontFamily: 'SourceHanSansSC-Regular',
  align: 'center', layoutLines: ['壳爱记', 'Ab 123'], boxMode: 'fixed',
  transform: { x: 20, y: 330, width: 180, height: 70, rotation: 13 } } as DiyElement;
const cases: { name: string; background: DiyElement[]; foreground?: DiyElement[]; bleed?: boolean; hd?: boolean }[] = [
  { name: 'images', background: [pic('plain', 10, 15), pic('x', 120, 15, { transform: { x: 120, y: 15, width: 65, height: 95, rotation: 0, flipX: true } }),
    pic('y', 10, 140, { transform: { x: 10, y: 140, width: 65, height: 95, rotation: 25, flipY: true } }),
    pic('xy', 120, 140, { contentMode: 'cover', transform: { x: 120, y: 140, width: 65, height: 65, rotation: -17, flipX: true, flipY: true } })] },
  { name: 'cutout', background: [pic('cutout', 20, 30, { type: 'cutout', assetId: 'a1', transform: { x: 20, y: 30, width: 170, height: 260, rotation: 17, flipX: true } })] },
  { name: 'text', background: [text, { ...text, id: 'flipped-text', transform: { x: 20, y: 30, width: 180, height: 70, rotation: -12, flipX: true } }] },
  { name: 'dual-bleed', bleed: true, background: [pic('back', -10, 0, { transform: { x: -10, y: 0, width: 180, height: 260, rotation: -10 } })],
    foreground: [pic('front', 40, 100, { scene: 'foreground', type: 'cutout', assetId: 'a1', transform: { x: 40, y: 100, width: 160, height: 240, rotation: 20, flipY: true } }), text] },
  { name: 'hd-print', hd: true, background: [pic('hd', 10, 10, { assetId: 'a2',
    transform: { x: 10, y: 10, width: 200, height: 300, rotation: 7, flipX: true } }), text] },
];
const noop = () => {};
export default function DiyCanvasDeviceExportAudit() {
  const ref = useRef<View>(null);
  const [resources, setResources] = useState<Awaited<ReturnType<typeof createAuditAssets>> | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!__DEV__) return;
    // 探针不经过工作区，需自行持有整组派生图，防止切换样本时被会话回收。
    const release = retainDiyCanvasVariants();
    void createAuditAssets().then(value => { if (!cancelled) setResources(value); });
    return () => { cancelled = true; release(); };
  }, []);
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('就绪：独立样本，不读写草稿');
  const seen = useRef(-1);
  const variants = ['native', 'svg', 'preview'] as const;
  const total = cases.length * variants.length;
  const item = cases[Math.max(0, Math.floor(step / variants.length)) % cases.length];
  const renderer = variants[step % variants.length];
  const pixelWidth = item.hd ? 1760 : 440;
  const pixelHeight = item.hd ? 3680 : 920;
  // 与正式链路一致：先按屏幕倍率分配绘制尺寸，最后归一化精确 PNG 像素。
  const renderWidth = Math.floor(pixelWidth / PixelRatio.get());
  const renderHeight = Math.floor(pixelHeight / PixelRatio.get());
  const contentWidth = renderWidth * (item.bleed ? 208 / 220 : 1);
  const contentHeight = renderHeight * (item.bleed ? 440 / 460 : 1);
  const offsetX = renderWidth * (item.bleed ? 6 / 220 : 0);
  const offsetY = renderHeight * (item.bleed ? 10 / 460 : 0);
  useEffect(() => {
    if (step < 0 || step >= total) return;
    const timeout = setTimeout(() => setMessage('TIMEOUT ' + item.name + ' ' + renderer), 20000);
    return () => clearTimeout(timeout);
  }, [step, item.name, renderer, total]);
  useEffect(() => {
    if (!resources || !ready || step < 0 || step >= total || seen.current === step) return;
    const timer = setTimeout(() => {
      seen.current = step;
      void captureRef(ref, { format: 'png', result: 'tmpfile' }).then(async uri => {
        // iOS view-shot 的指定尺寸还会乘屏幕倍率，沿用正式导出的最终像素归一化。
        const normalized = await manipulateAsync(uri, [{ resize: { width: pixelWidth, height: pixelHeight } }], { format: SaveFormat.PNG });
        const target = new File(resources.dir, item.name + '-' + renderer + '.png');
        if (target.exists) target.delete();
        new File(normalized.uri).copy(target);
        new File(normalized.uri).delete();
        releaseCapture(uri);
        setMessage(item.name + ' ' + renderer + ' 完成');
        setReady(false);
        setStep(step + 1);
      }).catch(error => setMessage(String(error)));
    }, 80);
    return () => clearTimeout(timer);
  }, [resources, ready, step, item.name, renderer, total, pixelWidth, pixelHeight]);
  if (!__DEV__ || !resources) return null;
  const scene = (key: 'background' | 'foreground', elements: DiyElement[]): DiyScene => ({ key, backgroundOpacity: 1, elements });
  const done = step >= total;
  return <View style={{ flex: 1, paddingTop: 45, alignItems: 'center', backgroundColor: '#ddd' }}>
    <Text>G4 像素对照 {Platform.OS} {step} {String(ready)}</Text><Text>{done ? `DONE ${total} PNG` : message}</Text>
    <Button disabled={!done} title="重新导出独立样本" onPress={() => { seen.current = -1; setReady(false); setStep(0); }} />
    {!done && renderer === 'preview' && <View key={step} ref={ref} collapsable={false} style={{ width: renderWidth, height: renderHeight }}>
      <DiyCanvasSvgLayers backgroundScene={scene('background', item.background)}
        foregroundScene={scene('foreground', item.foreground ?? [])} assetUriMap={resources.assetUriMap}
        flippedAssetUriMap={resources.flippedAssetUriMap} width={renderWidth} height={renderHeight}
        renderScale={contentWidth / 220} renderScaleY={contentHeight / 460}
        canvasOffsetX={offsetX} canvasOffsetY={offsetY}
        showBackgroundLayer showForegroundLayer backgroundLayerOpacity={1} onPreviewReadyChange={setReady} />
    </View>}
    {!done && renderer !== 'preview' && <DiyEditorCanvas key={step} ref={ref} backgroundScene={scene('background', item.background)}
      foregroundScene={scene('foreground', item.foreground ?? [])} assetUriMap={resources.assetUriMap}
      onPressElement={noop} onPressEmpty={noop} onBeginGesture={noop} onUpdateTransform={noop} onFinishGesture={noop}
      renderWidth={renderWidth} renderHeight={renderHeight} renderContentWidth={contentWidth}
      renderContentHeight={contentHeight} renderContentOffsetX={offsetX}
      renderContentOffsetY={offsetY} showCaseOverlay={false}
      transparentBackground transparentExportRenderer={renderer} ignoreElementOpacity
      onRenderReadyChange={setReady} />}
  </View>;
}
