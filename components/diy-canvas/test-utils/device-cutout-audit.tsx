/** 独立抠图渲染探针：仅临时开发入口挂载，不访问用户草稿。 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Text, View } from 'react-native';
import Svg from 'react-native-svg';
import { File, Paths } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { DiyCanvasSvgElement } from '../canvas-svg-element';
import { getCanvasImageNodeKey, getCanvasOutlineNodeKey, getSvgImageRevision, useCanvasNodeReadiness } from '../use-canvas-node-readiness';
import { getCachedDiyCutoutOutline, resolveDiyCutoutOutline } from '@/features/diy/image/cutout-outline';
import { resolveDiyCanvasPreviewUri } from '@/features/diy/image/canvas-preview-cache';
import { retainDiyCanvasVariants } from '@/features/diy/image/canvas-variant-cache';
import type { DiyElement } from '@/features/diy/document/types';
import fixtures from './device-export-fixtures.json';

const colors = ['#ff8800', '#00aaff', '#ff3388', '#ffffff'];
const base: DiyElement = { id: 'original', name: 'cutout audit', type: 'cutout', scene: 'background', assetId: 'sample',
  visible: true, locked: false, opacity: 1, contentMode: 'contain', outlineWidth: 4, outlineColor: colors[0],
  createdAt: '2026-10-21', updatedAt: '2026-10-21', transform: { x: 15, y: 15, width: 115, height: 180, rotation: 0 } };

export default function DeviceCutoutAudit() {
  const [uri, setUri] = useState<string>();
  const [timing, setTiming] = useState('准备独立透明样本');
  const [color, setColor] = useState(0);
  const [wide, setWide] = useState(false);
  const [copy, setCopy] = useState(false);
  const [cachedCopy, setCachedCopy] = useState(false);
  const [loads, setLoads] = useState({ original: 0, copy: 0 });
  const originalLoad = useCallback(() => setLoads(value => ({ ...value, original: value.original + 1 })), []);
  const copyLoad = useCallback(() => setLoads(value => ({ ...value, copy: value.copy + 1 })), []);
  useEffect(() => {
    if (!__DEV__) return;
    let cancelled = false;
    const release = retainDiyCanvasVariants();
    void (async () => {
      const source = new File(Paths.cache, 'cutout-audit-' + Date.now() + '.png');
      source.write(fixtures[1], { encoding: 'base64' });
      const hd = await manipulateAsync(source.uri, [{ resize: { width: 2048, height: 3072 } }], { format: SaveFormat.PNG });
      const started = Date.now();
      await resolveDiyCutoutOutline(hd.uri);
      const coldMs = Date.now() - started;
      const preview = await resolveDiyCanvasPreviewUri(hd.uri);
      if (!cancelled) { setTiming('2048×3072 冷轮廓 ' + coldMs + 'ms'); setUri(preview); }
    })().catch(() => { if (!cancelled) setTiming('样本准备失败，请重新挂载探针'); });
    return () => { cancelled = true; release(); };
  }, []);
  const original = { ...base, outlineWidth: wide ? 8 : 4, outlineColor: colors[color % colors.length] };
  const duplicate = { ...original, id: 'copy', transform: { ...original.transform, x: 150, y: 80 } };
  const elements = copy ? [original, duplicate] : [original];
  const keys = elements.flatMap(element => [getCanvasImageNodeKey(element, uri, getSvgImageRevision(element, 'main')),
    getCanvasOutlineNodeKey(element, uri)]);
  const { ready, onNodeState } = useCanvasNodeReadiness(keys);
  const handleCopy = () => {
    setCachedCopy(Boolean(getCachedDiyCutoutOutline(uri)));
    setCopy(true);
  };
  return <View style={{ flex: 1, paddingTop: 70, paddingHorizontal: 12, backgroundColor: '#eee' }}>
    <Text>抠图描边专项 · 不读写草稿</Text>
    <Text>{timing}</Text>
    <Text>{'颜色次数 ' + color + ' · 粗细 ' + (wide ? 8 : 4)}</Text>
    <Text>{'原图加载 ' + loads.original + ' · 副本加载 ' + loads.copy}</Text>
    <Text>{'副本轮廓首帧缓存 ' + cachedCopy + ' · 画布就绪 ' + Boolean(uri && ready)}</Text>
    <Svg width={300} height={300} viewBox="0 0 300 300" style={{ backgroundColor: '#333' }}>
      {uri ? elements.map(element => <DiyCanvasSvgElement key={element.id} element={element} uri={uri}
        keyPrefix="main" layerOpacity={1} onNodeState={onNodeState}
        onImageReady={element.id === 'original' ? originalLoad : copyLoad} />) : null}
    </Svg>
    <Button title="更换描边颜色" onPress={() => setColor(value => value + 1)} disabled={!uri || !ready} />
    <Button title="切换描边粗细" onPress={() => setWide(value => !value)} disabled={!uri || !ready} />
    <Button title="复制抠图图层" onPress={handleCopy} disabled={!uri || !ready || copy} />
  </View>;
}
