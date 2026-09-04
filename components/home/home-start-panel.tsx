import { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, Text, View } from 'react-native';

import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import { useDesignScale } from '@/hooks/use-design-scale';

import { HomeDeviceRecognitionAnimation } from './home-device-recognition-animation';

const PHONE_IMAGE_RATIO = 229 / 477;
const DEFAULT_MODEL_DRAW_SOURCE = require('@/assets/images/home-start-panel-default-model.png');
const DESIGN_WELCOME_TOP = 98;
const DESIGN_PHONE_WIDTH = 210;
const DESIGN_PHONE_TOP = 208;
const DESIGN_BUTTON_TOP = 388;
const DESIGN_BUTTON_SIZE = 60;
const DESIGN_PLUS_WIDTH = 26;
const DESIGN_PLUS_THICKNESS = 4;
const DESIGN_PHONE_MARGIN_TOP = 29;
const ANIMATION_STAGE_WIDTH_RATIO = 1.54;
const ANIMATION_IMAGE_RATIO = 682 / 1042;

type HomeStartPanelProps = {
  /** 点击开始创作时触发，并回传系统识别到的机型。 */
  onStartPress?: (currentDeviceModel: string | null) => void;
  /** 当前系统识别到的机型。 */
  currentDeviceModel?: string | null;
  /** 已识别到机型时使用的线稿图。 */
  currentModelDrawImageUri?: string | null;
  /** 是否展示首次进入的机型识别动画。 */
  showRecognitionAnimation?: boolean;
  /** 是否仍在读取本次启动的动画展示规则。 */
  recognitionAnimationDecisionPending?: boolean;
  /** 识别动画或识别过程未结束时隐藏底图。 */
  hidePhoneImage?: boolean;
  /** 识别动画已真实渲染。 */
  onRecognitionAnimationReady?: () => void;
  /** 识别动画坍缩结束。 */
  onRecognitionAnimationDismissed?: () => void;
};

/**
 * 首页中部的开始创作主面板。
 */
export function HomeStartPanel({
  onStartPress,
  currentDeviceModel = null,
  currentModelDrawImageUri = null,
  showRecognitionAnimation = false,
  recognitionAnimationDecisionPending = false,
  hidePhoneImage = false,
  onRecognitionAnimationReady,
  onRecognitionAnimationDismissed,
}: HomeStartPanelProps) {
  const { width: screenWidth, height, scale, scaleSize } = useDesignScale();
  const phoneWidth = DESIGN_PHONE_WIDTH * scale;
  const phoneHeight = phoneWidth / PHONE_IMAGE_RATIO;
  const animationStageWidth = phoneWidth * ANIMATION_STAGE_WIDTH_RATIO;
  const animationStageHeight = animationStageWidth / ANIMATION_IMAGE_RATIO;
  const animationStageTop = Math.max((height - animationStageHeight) / 2, 0);
  const animationStageLeft = Math.max((screenWidth - animationStageWidth) / 2, 0);
  const panelMinHeight = Math.max(height - 96, 420);
  const buttonSize = scaleSize(DESIGN_BUTTON_SIZE);
  const plusWidth = scaleSize(DESIGN_PLUS_WIDTH);
  const plusThickness = Math.max(scaleSize(DESIGN_PLUS_THICKNESS), 3);
  const buttonTop = scaleSize(DESIGN_BUTTON_TOP - DESIGN_PHONE_TOP);
  const [resolvedModelDrawImageUri, setResolvedModelDrawImageUri] = useState(currentModelDrawImageUri);
  const [recognitionAnimationReady, setRecognitionAnimationReady] = useState(false);
  const previousShowRecognitionAnimationRef = useRef(showRecognitionAnimation);
  const isRecognitionAnimationStarting =
    showRecognitionAnimation && !previousShowRecognitionAnimationRef.current;
  const canHidePhoneForRecognitionAnimation =
    showRecognitionAnimation && recognitionAnimationReady && !isRecognitionAnimationStarting;

  useEffect(() => {
    previousShowRecognitionAnimationRef.current = showRecognitionAnimation;

    if (showRecognitionAnimation) {
      setRecognitionAnimationReady(false);
      return;
    }

    setRecognitionAnimationReady(true);
  }, [showRecognitionAnimation]);

  useEffect(() => {
    let cancelled = false;

    // void resolveCachedDeviceAssetUri(currentModelDrawImageUri, {
    //   strategy: 'fast',
    //   priority: 'high',
    // }).then((uri) => {
    //   if (!cancelled) {
    //     setResolvedModelDrawImageUri(uri || currentModelDrawImageUri);
    //   }
    // });

    return () => {
      cancelled = true;
    };
  }, [currentModelDrawImageUri]);

  return (
    <View
      style={{
        flex: 1,
        width: '100%',
        minHeight: panelMinHeight,
        alignItems: 'center',
        paddingTop: scaleSize(DESIGN_WELCOME_TOP),
      }}>
      <View style={{ alignItems: 'center' }}>
        <Text
          style={{
            color: '#000000',
            fontSize: scaleSize(28),
            fontWeight: '400',
            lineHeight: scaleSize(36),
            textAlign: 'center',
          }}>
          Hi，欢迎来到壳爱记!
        </Text>
        <Text
          style={{
            marginTop: scaleSize(14),
            marginBottom: scaleSize(16),
            color: 'rgba(0, 0, 0, 0.7)',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(22),
            textAlign: 'center',
          }}>
          点击“+ 开始创作”{'\n'}即可快速创建您的专属手机壳
        </Text>
      </View>
      <View
        style={{
          marginTop: scaleSize(DESIGN_PHONE_MARGIN_TOP),
          width: phoneWidth,
          height: phoneHeight,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Image
          // source={resolvedModelDrawImageUri ? { uri: resolvedModelDrawImageUri } : DEFAULT_MODEL_DRAW_SOURCE}
          source={DEFAULT_MODEL_DRAW_SOURCE}
          style={{
            width: phoneWidth,
            height: phoneHeight,
            resizeMode: 'contain',
            opacity:
              recognitionAnimationDecisionPending ||
              hidePhoneImage ||
              canHidePhoneForRecognitionAnimation
                ? 0
                : 1,
          }}
        />

        {!recognitionAnimationDecisionPending && !showRecognitionAnimation ? (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              top: buttonTop,
              left: 0,
              right: 0,
              alignItems: 'center',
            }}>
            <Pressable
              accessibilityRole="button"
              hitSlop={scaleSize(12)}
              onPress={() => onStartPress?.(currentDeviceModel)}
              style={{
                width: buttonSize,
                height: buttonSize,
                borderRadius: buttonSize / 2,
                backgroundColor: '#222222',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: 1,
                shadowColor: '#000000',
                shadowOpacity: Platform.OS === 'ios' ? 0.12 : 0.18,
                shadowRadius: scaleSize(6),
                shadowOffset: {
                  width: 0,
                  height: scaleSize(2),
                },
                elevation: 4,
              }}>
              <View
                style={{
                  width: plusWidth,
                  height: plusWidth,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <View
                  style={{
                    position: 'absolute',
                    width: plusWidth,
                    height: plusThickness,
                    borderRadius: plusThickness,
                    backgroundColor: '#FFFFFF',
                  }}
                />
                <View
                  style={{
                    position: 'absolute',
                    width: plusThickness,
                    height: plusWidth,
                    borderRadius: plusThickness,
                    backgroundColor: '#FFFFFF',
                  }}
                />
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              hitSlop={scaleSize(8)}
              onPress={() => onStartPress?.(currentDeviceModel)}
              style={{
                marginTop: scaleSize(14),
                minWidth: scaleSize(96),
                minHeight: scaleSize(28),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(16),
                  fontWeight: '500',
                  textAlign: 'center',
                }}>
                开始创作
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      {showRecognitionAnimation ? (
        <HomeDeviceRecognitionAnimation
          width={animationStageWidth}
          height={animationStageHeight}
          top={animationStageTop}
          left={animationStageLeft}
          onReady={() => {
            setRecognitionAnimationReady(true);
            onRecognitionAnimationReady?.();
          }}
          onDismissed={() => onRecognitionAnimationDismissed?.()}
        />
      ) : null}
    </View>
  );
}
