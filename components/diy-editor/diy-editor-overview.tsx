import { memo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DiyDraft, DiySceneKey } from '@/features/diy-editor/types';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';

import { DiyEditorCanvas } from './diy-editor-canvas';
import { DiyBackIcon } from './diy-editor-icons';

const VIEW_360_ICON = require('../../assets/images/ui/diy-editor/view-360.png');
const UPLOAD_ICON = require('../../assets/images/ui/diy-editor/upload.png');
const NEXT_ICON = require('../../assets/images/ui/diy-editor/next.png');
const HELP_ICON = require('../../assets/images/ui/diy-editor/help.png');

type DiyEditorOverviewProps = {
  draft: DiyDraft;
  mode: 'single' | 'dual';
  assetUriMap: Record<string, string>;
  submitting: boolean;
  previewing: boolean;
  onBack: () => void;
  onSelectScene: (scene: DiySceneKey) => void;
  onEdit: () => void;
  onUpload: (source: 'camera' | 'library') => void;
  onPreview: () => void;
  onNext: () => void;
  onSubmit: () => void;
};

function hasVisibleContent(draft: DiyDraft, scene: DiySceneKey) {
  return draft.scenes[scene].elements.some((element) => element.visible);
}

export const DiyEditorOverview = memo(function DiyEditorOverview({
  draft,
  mode,
  assetUriMap,
  submitting,
  previewing,
  onBack,
  onSelectScene,
  onEdit,
  onUpload,
  onPreview,
  onNext,
  onSubmit,
}: DiyEditorOverviewProps) {
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const bottomSpacing = useBottomSafeSpacing({ minimum: scaleSize(34) });
  const [sourceSheetVisible, setSourceSheetVisible] = useState(false);
  const [pendingUploadSource, setPendingUploadSource] = useState<'camera' | 'library' | null>(null);
  const activeScene = mode === 'single' ? 'foreground' : draft.activeScene;
  const hasCurrentContent = hasVisibleContent(draft, activeScene);
  const hasBackground = hasVisibleContent(draft, 'background');
  const primaryDisabled = mode === 'dual' && activeScene === 'background' ? !hasBackground : !hasCurrentContent && mode === 'single';
  const phoneWidth = scaleSize(231);
  const phoneHeight = scaleSize(475);
  const canvasScale = phoneWidth / scaleSize(220);

  const chooseSource = (source: 'camera' | 'library') => {
    setPendingUploadSource(source);
    setSourceSheetVisible(false);
  };

  const closeSourceSheet = () => {
    setPendingUploadSource(null);
    setSourceSheetVisible(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F6F6F6' }}>
      <View style={{ paddingTop: insets.top, height: insets.top + scaleSize(52), position: 'relative' }}>
        <Pressable onPress={onBack} hitSlop={12} style={{ position: 'absolute', left: scaleSize(12), bottom: scaleSize(10), width: scaleSize(24), height: scaleSize(24), alignItems: 'center', justifyContent: 'center' }}>
          <DiyBackIcon size={scaleSize(24)} />
        </Pressable>
        {mode === 'dual' ? (
          <View style={{ height: scaleSize(52), marginHorizontal: scaleSize(58), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            {(['background', 'foreground'] as const).map((scene, index) => {
              const active = scene === activeScene;
              return (
                <View key={scene} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Pressable onPress={() => onSelectScene(scene)} style={{ height: scaleSize(52), justifyContent: 'center', position: 'relative' }}>
                    <Text style={{ color: active ? '#15171E' : '#999999', fontSize: scaleSize(active ? 16 : 14), fontWeight: active ? '500' : '400' }}>
                      {index + 1}. 设计{scene === 'background' ? '背景图' : '前景图'}
                    </Text>
                    {active ? <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: scaleSize(2), backgroundColor: '#222222' }} /> : null}
                  </Pressable>
                  {scene === 'background' ? <Image source={NEXT_ICON} style={{ width: scaleSize(16), height: scaleSize(16), marginLeft: scaleSize(18) }} /> : null}
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={{ textAlign: 'center', marginTop: scaleSize(15), color: '#15171E', fontSize: scaleSize(16), fontWeight: '500' }}>设计图片</Text>
        )}
        <Image source={HELP_ICON} style={{ position: 'absolute', right: scaleSize(12), bottom: scaleSize(14), width: scaleSize(16), height: scaleSize(16) }} />
      </View>

      <View style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ marginTop: scaleSize(40), width: phoneWidth, height: phoneHeight }}>
          <DiyEditorCanvas
            backgroundScene={draft.scenes.background}
            foregroundScene={draft.scenes.foreground}
            assetUriMap={assetUriMap}
            onPressElement={() => undefined}
            onPressEmpty={() => undefined}
            onBeginGesture={() => undefined}
            onUpdateTransform={() => undefined}
            onFinishGesture={() => undefined}
            displayScale={canvasScale}
            interactionWidth={phoneWidth}
            interactionHeight={phoneHeight}
            interactiveSceneKey={undefined}
            showBackgroundLayer={mode === 'dual'}
            showForegroundLayer={mode === 'single' || activeScene === 'foreground'}
            backgroundLayerOpacity={mode === 'dual' && activeScene === 'foreground' ? draft.scenes.foreground.backgroundOpacity : 1}
            showCaseOverlay
            caseBaseImageUri={draft.product.caseBaseImageUri}
            caseBackImageUri={draft.product.caseBackImageUri}
            caseMaskImageUri={draft.product.caseMaskImageUri}
          />
          {!hasCurrentContent ? (
            <Pressable
              onPress={() => setSourceSheetVisible(true)}
              style={{
                position: 'absolute',
                left: '50%',
                top: '57%',
                marginLeft: scaleSize(-42.5),
                marginTop: scaleSize(-42.5),
                width: scaleSize(85),
                height: scaleSize(85),
                borderRadius: scaleSize(20),
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: 'rgba(28,28,30,0.3)',
                backgroundColor: '#F6F6F6',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Image source={UPLOAD_ICON} style={{ width: scaleSize(24), height: scaleSize(24) }} />
              <Text style={{ marginTop: scaleSize(6), color: '#222222', fontSize: scaleSize(12) }}>上传图片</Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable onPress={onPreview} disabled={previewing || !hasCurrentContent} style={{ marginTop: scaleSize(40), width: scaleSize(170), height: scaleSize(46), borderRadius: scaleSize(23), borderWidth: 0.5, borderColor: 'rgba(34,34,34,0.1)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', opacity: hasCurrentContent ? 1 : 0.55 }}>
          {previewing ? <ActivityIndicator size="small" color="#222222" /> : <><Image source={VIEW_360_ICON} style={{ width: scaleSize(24), height: scaleSize(24) }} /><Text style={{ marginLeft: scaleSize(7), color: '#000000', fontSize: scaleSize(12) }}>360°View</Text></>}
        </Pressable>
      </View>

      <View style={{ paddingBottom: bottomSpacing, flexDirection: 'row', justifyContent: 'center', gap: scaleSize(15) }}>
        <Pressable onPress={onEdit} style={{ width: scaleSize(100), height: scaleSize(50), borderRadius: scaleSize(25), borderWidth: 1, borderColor: '#1C1C1E', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#1C1C1E', fontSize: scaleSize(16), fontWeight: '500' }}>编辑</Text>
        </Pressable>
        <Pressable disabled={primaryDisabled || submitting} onPress={mode === 'dual' && activeScene === 'background' ? onNext : onSubmit} style={{ width: scaleSize(220), height: scaleSize(50), borderRadius: scaleSize(25), backgroundColor: primaryDisabled ? 'rgba(28,28,30,0.2)' : '#1C1C1E', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#FFFFFF', fontSize: scaleSize(16), fontWeight: '500' }}>{submitting ? '正在生成...' : mode === 'dual' && activeScene === 'background' ? '下一步' : '提交制作'}</Text>
        </Pressable>
      </View>

      <BottomSheetModal
        visible={sourceSheetVisible}
        onClose={closeSourceSheet}
        onAfterClose={() => {
          if (!pendingUploadSource) return;
          const source = pendingUploadSource;
          setPendingUploadSource(null);
          onUpload(source);
        }}
        sheetStyle={{ borderTopLeftRadius: scaleSize(22), borderTopRightRadius: scaleSize(22), overflow: 'hidden', backgroundColor: '#F6F6F6' }}>
        {([{ label: '拍摄', source: 'camera' }, { label: '从手机相册选择', source: 'library' }] as const).map((item) => (
          <Pressable key={item.source} onPress={() => chooseSource(item.source)} style={{ height: scaleSize(57), backgroundColor: '#FFFFFF', borderBottomWidth: 0.5, borderBottomColor: '#EEEEEE', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>{item.label}</Text>
          </Pressable>
        ))}
        <View style={{ height: scaleSize(10) }} />
        <Pressable onPress={closeSourceSheet} style={{ height: scaleSize(56) + bottomSpacing, paddingBottom: bottomSpacing, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>取消</Text>
        </Pressable>
      </BottomSheetModal>
    </View>
  );
});
