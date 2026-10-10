import { ActivityIndicator, Image, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import type { CropStageProps } from '../index.type';

/** 原裁剪舞台：图片、四块遮罩、九宫格与四角手势共用一套几何状态。 */
export function CropStage({
  scaleSize,
  handleStageLayout,
  stageHeight,
  imageUri,
  displayFrame,
  cropRect,
  moveGesture,
  northWestGesture,
  northEastGesture,
  southWestGesture,
  southEastGesture,
  mode,
}: CropStageProps) {
  return (
        <View
          onLayout={handleStageLayout}
          style={{
            flex: 1,
            minHeight: stageHeight,
            borderRadius: scaleSize(24),
            backgroundColor: '#1B1B1B',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}>
          {imageUri && displayFrame && cropRect ? (
            <View
              style={{
                width: displayFrame.width,
                height: displayFrame.height,
                position: 'relative',
              }}>
              <Image
                source={{ uri: imageUri }}
                resizeMode="contain"
                style={{
                  width: displayFrame.width,
                  height: displayFrame.height,
                }}
              />

              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: displayFrame.width,
                  height: cropRect.y,
                  backgroundColor: 'rgba(0,0,0,0.52)',
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  top: cropRect.y + cropRect.height,
                  width: displayFrame.width,
                  height: Math.max(0, displayFrame.height - cropRect.y - cropRect.height),
                  backgroundColor: 'rgba(0,0,0,0.52)',
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  top: cropRect.y,
                  width: cropRect.x,
                  height: cropRect.height,
                  backgroundColor: 'rgba(0,0,0,0.52)',
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: cropRect.x + cropRect.width,
                  top: cropRect.y,
                  width: Math.max(0, displayFrame.width - cropRect.x - cropRect.width),
                  height: cropRect.height,
                  backgroundColor: 'rgba(0,0,0,0.52)',
                }}
              />

              <GestureDetector gesture={moveGesture}>
                <View
                  style={{
                    position: 'absolute',
                    left: cropRect.x,
                    top: cropRect.y,
                    width: cropRect.width,
                    height: cropRect.height,
                    borderRadius: scaleSize(14),
                    borderWidth: scaleSize(2),
                    borderColor: '#FFFFFF',
                    backgroundColor: 'transparent',
                    // 九宫格参考线保持在可拖动裁剪框内部。
                    overflow: 'hidden',
                  }}>
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: cropRect.width / 3,
                      top: 0,
                      bottom: 0,
                      width: 1,
                      backgroundColor: 'rgba(255,255,255,0.36)',
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: (cropRect.width / 3) * 2,
                      top: 0,
                      bottom: 0,
                      width: 1,
                      backgroundColor: 'rgba(255,255,255,0.36)',
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: cropRect.height / 3,
                      left: 0,
                      right: 0,
                      height: 1,
                      backgroundColor: 'rgba(255,255,255,0.36)',
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: (cropRect.height / 3) * 2,
                      left: 0,
                      right: 0,
                      height: 1,
                      backgroundColor: 'rgba(255,255,255,0.36)',
                    }}
                  />
                </View>
              </GestureDetector>

              {(
                [
                  { key: 'nw', left: cropRect.x, top: cropRect.y, gesture: northWestGesture },
                  {
                    key: 'ne',
                    left: cropRect.x + cropRect.width,
                    top: cropRect.y,
                    gesture: northEastGesture,
                  },
                  {
                    key: 'sw',
                    left: cropRect.x,
                    top: cropRect.y + cropRect.height,
                    gesture: southWestGesture,
                  },
                  {
                    key: 'se',
                    left: cropRect.x + cropRect.width,
                    top: cropRect.y + cropRect.height,
                    gesture: southEastGesture,
                  },
                ] as const
              ).map((handle) => (
                <GestureDetector key={handle.key} gesture={handle.gesture}>
                  <View
                    style={{
                      position: 'absolute',
                      left: handle.left - scaleSize(12),
                      top: handle.top - scaleSize(12),
                      width: scaleSize(24),
                      height: scaleSize(24),
                      borderRadius: scaleSize(12),
                      backgroundColor: '#FFFFFF',
                      borderWidth: 1,
                      borderColor: '#222222',
                    }}
                  />
                </GestureDetector>
              ))}
            </View>
          ) : (
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text
              style={{
                marginTop: scaleSize(10),
                color: 'rgba(255,255,255,0.72)',
                  fontSize: scaleSize(13),
              }}>
                {mode === 'cutout' ? '正在准备抠图裁剪区域...' : '正在准备裁剪画布...'}
              </Text>
            </View>
          )}
        </View>
  );
}
