import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DiyBackIcon } from '@/components/diy-editor/diy-editor-icons';
import { CropStage } from './components/crop-stage';
import { CROP_PRESETS, useDiyImageCropLogic } from './index.logic';

/** DIY 裁剪页仅组合视图，参数、手势和确认写回由逻辑层提供。 */
export function DiyImageCropScreen() {
  const {
    router,
    insets,
    scaleSize,
    bottomSafeSpacing,
    brandName,
    modelName,
    mode,
    imageUri,
    activePresetKey,
    cropRect,
    isSubmitting,
    displayFrame,
    moveGesture,
    northWestGesture,
    northEastGesture,
    southWestGesture,
    southEastGesture,
    handleSelectPreset,
    handleStageLayout,
    handleConfirm,
    stageHeight,
    hasReadyState,
  } = useDiyImageCropLogic();
  return (
    <View style={{ flex: 1, backgroundColor: '#111111' }}>
      <StatusBar style="light" translucent backgroundColor="transparent" />
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(16),
          backgroundColor: '#111111',
        }}>
        <View
          style={{
            height: scaleSize(44),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => router.back()}
            style={{
              width: scaleSize(36),
              height: scaleSize(36),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyBackIcon size={scaleSize(24)} color="#FFFFFF" />
          </Pressable>

          <View style={{ flex: 1, paddingHorizontal: scaleSize(12) }}>
            <Text
              numberOfLines={1}
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(16),
                fontWeight: '600',
                textAlign: 'center',
              }}>
              {mode === 'cutout' ? '设计图案' : '裁剪图片'}
            </Text>
            <Text
              numberOfLines={1}
            style={{
              marginTop: scaleSize(2),
              color: 'rgba(255,255,255,0.64)',
                fontSize: scaleSize(11),
                textAlign: 'center',
            }}>
              {mode === 'cutout'
                ? '拖动裁剪框，截取需要抠图的主体'
                : brandName
                  ? `${brandName} ${modelName ?? ''}`.trim()
                  : modelName ?? '选择图案'}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={!hasReadyState || isSubmitting}
            hitSlop={12}
            onPress={() => {
              void handleConfirm();
            }}
            style={{
              minWidth: scaleSize(48),
              height: scaleSize(32),
              borderRadius: scaleSize(16),
              backgroundColor: hasReadyState ? '#FFFFFF' : 'rgba(255,255,255,0.18)',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: scaleSize(12),
            }}>
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#222222" />
            ) : (
              <Text
                style={{
                  color: hasReadyState ? '#222222' : 'rgba(255,255,255,0.68)',
                  fontSize: scaleSize(13),
                  fontWeight: '600',
                }}>
                确认
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      <View
        style={{
          flex: 1,
          paddingHorizontal: scaleSize(20),
          paddingTop: scaleSize(18),
          paddingBottom: bottomSafeSpacing,
          justifyContent: 'space-between',
        }}>
        <CropStage
          scaleSize={scaleSize}
          handleStageLayout={handleStageLayout}
          stageHeight={stageHeight}
          imageUri={imageUri}
          displayFrame={displayFrame}
          cropRect={cropRect}
          moveGesture={moveGesture}
          northWestGesture={northWestGesture}
          northEastGesture={northEastGesture}
          southWestGesture={southWestGesture}
          southEastGesture={southEastGesture}
          mode={mode}
        />

        <View
          style={{
            marginTop: scaleSize(18),
            paddingHorizontal: scaleSize(8),
          }}>
          <View
            style={{
              marginTop: scaleSize(6),
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: scaleSize(10),
            }}>
            {CROP_PRESETS.map((preset) => {
              const active = preset.key === activePresetKey;

              return (
                <Pressable
                  key={preset.key}
                  onPress={() => handleSelectPreset(preset.key)}
                  style={{
                    flex: 1,
                    height: scaleSize(40),
                    borderRadius: scaleSize(20),
                    backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.1)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.16)',
                  }}>
                  <Text
                    style={{
                      color: active ? '#222222' : '#FFFFFF',
                      fontSize: scaleSize(13),
                      fontWeight: active ? '600' : '400',
                    }}>
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}
