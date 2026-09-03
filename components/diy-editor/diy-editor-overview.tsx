import { memo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DiyDraft, DiySceneKey } from '@/features/diy-editor/types';
import { hasRequiredDiyPreviewBackground } from '@/features/diy-editor/utils';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';

import { DiyEditorCanvas } from './diy-editor-canvas';
import { DiyBackIcon } from './diy-editor-icons';
import { useAccountProfile } from '@/features/account';
import { useRouter } from 'expo-router';

const VIEW_360_ICON = require('../../assets/images/ui/diy-editor/view-360.png');
const UPLOAD_ICON = require('../../assets/images/ui/diy-editor/upload.png');
const NEXT_ICON = require('../../assets/images/ui/diy-editor/next.png');
const DUAL_HEADER_HEIGHT = 44;
const DUAL_HEADER_ACTIVE_TITLE_CENTER_X = 116;
const DUAL_HEADER_INACTIVE_TITLE_CENTER_X = 263.5;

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

export const DiyEditorOverview = memo(function DiyEditorOverview({ draft, mode, assetUriMap, submitting, previewing, onBack, onSelectScene, onEdit, onUpload, onPreview, onNext, onSubmit }: DiyEditorOverviewProps) {
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();

  const router = useRouter();
  const { profile } = useAccountProfile();

  const bottomSpacing = useBottomSafeSpacing({ minimum: scaleSize(34) });
  const [sourceSheetVisible, setSourceSheetVisible] = useState(false);
  const [pendingUploadSource, setPendingUploadSource] = useState<'camera' | 'library' | null>(null);
  const activeScene = mode === 'single' ? 'foreground' : draft.activeScene;
  const hasCurrentContent = hasVisibleContent(draft, activeScene);
  const hasBackground = hasVisibleContent(draft, 'background');
  const hasForeground = hasVisibleContent(draft, 'foreground');
  const previewDisabled =
    previewing ||
    !hasRequiredDiyPreviewBackground(mode, {
      hasBackgroundContent: hasBackground,
      hasForegroundContent: hasForeground,
    });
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
      <View
        pointerEvents='box-none'
        style={{
          paddingTop: insets.top,
          height: insets.top + scaleSize(mode === 'dual' ? DUAL_HEADER_HEIGHT : 52),
          position: 'relative',
          zIndex: 100,
          elevation: 100,
        }}
      >
        <Pressable
          onPress={onBack}
          hitSlop={12}
          style={{
            position: 'absolute',
            left: scaleSize(12),
            top: insets.top + scaleSize(mode === 'dual' ? 10 : 18),
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 101,
            elevation: 101,
          }}
        >
          <DiyBackIcon size={scaleSize(24)} />
        </Pressable>
        {mode === 'dual' ? (
          <>
            {(['background', 'foreground'] as const).map((scene, index) => {
              const active = scene === activeScene;
              const titleCenterX = index === 0 ? DUAL_HEADER_ACTIVE_TITLE_CENTER_X : DUAL_HEADER_INACTIVE_TITLE_CENTER_X;

              return (
                <Pressable
                  key={scene}
                  onPress={() => onSelectScene(scene)}
                  style={{
                    position: 'absolute',
                    left: scaleSize(titleCenterX - 60),
                    top: insets.top,
                    width: scaleSize(120),
                    height: scaleSize(DUAL_HEADER_HEIGHT),
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 101,
                    elevation: 101,
                  }}
                >
                  <Text
                    style={{
                      color: active ? '#15171E' : '#999999',
                      fontSize: scaleSize(active ? 16 : 14),
                      fontWeight: active ? '500' : '400',
                      textAlign: 'center',
                    }}
                  >
                    {index + 1}. 设计{scene === 'background' ? '背景图' : '前景图'}
                  </Text>
                </Pressable>
              );
            })}
            <Image
              source={NEXT_ICON}
              style={{
                position: 'absolute',
                left: scaleSize(185),
                top: insets.top + scaleSize(14),
                width: scaleSize(16),
                height: scaleSize(16),
              }}
            />
            <View
              style={{
                position: 'absolute',
                left: scaleSize(71),
                top: insets.top + scaleSize(42),
                width: scaleSize(91),
                height: scaleSize(2),
                borderRadius: scaleSize(2),
                backgroundColor: '#222222',
                opacity: activeScene === 'background' ? 1 : 0,
              }}
            />
            <View
              style={{
                position: 'absolute',
                left: scaleSize(219),
                top: insets.top + scaleSize(42),
                width: scaleSize(91),
                height: scaleSize(2),
                borderRadius: scaleSize(2),
                backgroundColor: '#222222',
                opacity: activeScene === 'foreground' ? 1 : 0,
              }}
            />
          </>
        ) : (
          <Text style={{ textAlign: 'center', marginTop: scaleSize(15), color: '#15171E', fontSize: scaleSize(16), fontWeight: '500' }}>设计图案</Text>
        )}
      </View>

      <View style={{ flex: 1, alignItems: 'center', zIndex: 1 }}>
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
            showRingLayer={Boolean(
              draft.product.caseRingImageUri &&
                draft.product.materialVariantKey?.toLowerCase() === 'mag-safe'
            )}
            backgroundLayerOpacity={mode === 'dual' && activeScene === 'foreground' ? draft.scenes.foreground.backgroundOpacity : 1}
            showCaseOverlay
            caseBaseImageUri={draft.product.caseBaseImageUri}
            caseBackImageUri={draft.product.caseBackImageUri}
            caseRingImageUri={draft.product.caseRingImageUri}
            caseMaskImageUri={draft.product.caseMaskImageUri}
          />
          {!hasCurrentContent ? (
            <Pressable
              onPress={() => {
                if (profile && !profile?.isLoggedIn) {
                  router.push({
                    pathname: '/mine-login',
                  });
                  return;
                }
                setSourceSheetVisible(true);
              }}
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
              }}
            >
              <Image source={UPLOAD_ICON} style={{ width: scaleSize(24), height: scaleSize(24) }} />
              <Text style={{ marginTop: scaleSize(6), color: '#222222', fontSize: scaleSize(12) }}>上传图片</Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole='button'
          accessibilityLabel='360°View'
          accessibilityState={{ disabled: previewDisabled }}
          onPress={onPreview}
          disabled={previewDisabled}
          style={{ marginTop: scaleSize(40), width: scaleSize(170), height: scaleSize(46), borderRadius: scaleSize(23), borderWidth: 0.5, borderColor: 'rgba(34,34,34,0.1)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', opacity: previewDisabled ? 0.45 : 1 }}
        >
          {previewing ? (
            <ActivityIndicator size='small' color='#222222' />
          ) : (
            <>
              <Image source={VIEW_360_ICON} style={{ width: scaleSize(24), height: scaleSize(24) }} />
              <Text style={{ marginLeft: scaleSize(7), color: '#000000', fontSize: scaleSize(12) }}>360°View</Text>
            </>
          )}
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
        sheetStyle={{ borderTopLeftRadius: scaleSize(22), borderTopRightRadius: scaleSize(22), overflow: 'hidden', backgroundColor: '#F6F6F6' }}
      >
        {(
          [
            { label: '拍摄', source: 'camera' },
            { label: '从手机相册选择', source: 'library' },
          ] as const
        ).map((item) => (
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
