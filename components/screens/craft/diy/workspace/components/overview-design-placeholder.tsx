import { ActivityIndicator, Image, Text, View } from 'react-native';
import type { DiyDraft } from '@/features/diy/document/types';
import { useOverviewTransition } from './use-overview-transition';

/** 恢复期间只展示机型底图；元素仅由真实画布绘制，避免纹理截图切换引起位置跳动。
 * 覆盖层位于截图目标之外，不参与保存、预览或印刷导出。
 */
export function OverviewDesignPlaceholder({ draft, width, height, ready }: { draft: DiyDraft; width: number; height: number; ready: boolean }) {
  const back = draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri;
  const baseSource = back ? { uri: back } : require('@/assets/images/default-phone.png');
  const { hidden, showRecovery } = useOverviewTransition(ready);
  if (hidden) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height,
      backgroundColor: '#F6F6F6', alignItems: 'center', justifyContent: 'center' }}>
      {/* 与最终画布使用同一资源、尺寸和原点，恢复态不另行缩放。 */}
      <Image source={baseSource} fadeDuration={0} resizeMode="stretch"
        style={{ position: 'absolute', left: 0, top: 0, width, height }} />
      {draft.product.caseMaskImageUri ? <Image source={{ uri: draft.product.caseMaskImageUri }}
        fadeDuration={0} resizeMode="stretch"
        style={{ position: 'absolute', left: 0, top: 0, width, height }} /> : null}
      {showRecovery ? <>
        <ActivityIndicator color="#777777" />
        <Text style={{ marginTop: 12, color: '#777777', fontSize: 13 }}>正在恢复设计</Text>
      </> : null}
    </View>
  );
}
