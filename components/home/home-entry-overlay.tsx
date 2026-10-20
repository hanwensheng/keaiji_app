import { useRouter } from 'expo-router';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, View } from 'react-native';

import { DeviceNotDetectedSheet } from '@/components/home/device-not-detected-sheet';
import { HomeDeviceRecognitionAnimation } from '@/components/home/home-device-recognition-animation';
import { HomeStartPanel } from '@/components/home/home-start-panel';
import { UnsupportedDeviceSheet } from '@/components/home/unsupported-device-sheet';
import { showGlobalToast } from '@/components/ui/toast-service';
import { debugLog } from '@/api';
import { prefetchDeviceModelAssets } from '@/features/app-cache/model-cache';
import { prefetchCatalogSelectionAssets } from '@/features/catalog/effect-model-prefetch';
import type { CatalogBrand, CatalogModel } from '@/features/catalog';
import {
  createDraftFromSupportedDevice,
  resolveSupportedDeviceByModel,
  type ResolvedSupportedDevice,
} from '@/features/device/supported-device-draft';
import type { DiyDraft } from '@/features/diy/document/types';
import {
  dismissSheet,
  getCurrentSheet,
  requestSheet,
  useSheetQueue,
} from '@/features/sheet-queue';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useCurrentDeviceModel } from '@/hooks/use-current-device-model';
import {
  commitDeviceRecognitionAnimationShownThisLaunch,
  shouldShowDeviceRecognitionAnimationThisLaunch,
} from '@/features/home-entry-animation/repository';
import { formatDeviceIdentityDisplayName } from '@/utils/normalize-device-model';

export const HOME_SHEET_ID = {
  UNSUPPORTED: 'device-unsupported',
  NOT_DETECTED: 'device-not-detected',
} as const;

const HOME_ENTRY_OVERLAY_Z_INDEX = 160;

// 首页只关闭自己拥有的提示，保留协议等其他流程的弹窗。
function dismissHomeDeviceSheets() {
  dismissSheet(HOME_SHEET_ID.UNSUPPORTED);
  dismissSheet(HOME_SHEET_ID.NOT_DETECTED);
}

type HomeEntryOverlayProps = {
  showStartPanel: boolean;
  onDraftCreated: (draft: DiyDraft) => void;
  unsupportedDeviceModel?: string | null;
};

/**
 * 首页入口覆盖层。
 *
 * 链路说明：
 * 1. 进入首页时静默检测机型；默认按未匹配处理，匹配成功只缓存结果并预取资源。
 * 2. 开始创作必须由用户手动点击：已匹配则创建草稿，未匹配则进入手动选择机型。
 */
export function HomeEntryOverlay({
  showStartPanel,
  onDraftCreated,
  unsupportedDeviceModel: unsupportedDeviceModelOverride,
}: HomeEntryOverlayProps) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { width: screenWidth, height: screenHeight, scaleSize } = useDesignScale();
  const tabBarBottomInset = useBottomSafeSpacing({ minimum: scaleSize(30) });
  const tabBarReservedHeight = scaleSize(68) + tabBarBottomInset;
  const currentDeviceModel = useCurrentDeviceModel();
  const { current: currentSheet, isVisible } = useSheetQueue();

  const [shouldRenderStartPanel, setShouldRenderStartPanel] = useState(showStartPanel);
  const [unsupportedDeviceModel, setUnsupportedDeviceModel] = useState<string | null>(null);
  const [launchingDesign, setLaunchingDesign] = useState(false);
  const [deviceSupportStatus, setDeviceSupportStatus] = useState<
    'idle' | 'checking' | 'supported' | 'unsupported' | 'not-detected'
  >('idle');
  const [resolvedSupportedDevice, setResolvedSupportedDevice] = useState<ResolvedSupportedDevice | null>(null);
  const [animationDecisionReady, setAnimationDecisionReady] = useState(false);
  const [showRecognitionAnimation, setShowRecognitionAnimation] = useState(false);
  const [recognitionAnimationDismissed, setRecognitionAnimationDismissed] = useState(false);
  // 恢复既有草稿时只覆盖 GIF，不能在坍缩瞬间露出空白的开始创作面板。
  const shouldShowEntryPanel = showStartPanel;
  // GIF 在每次首页冷启动都按本地次数规则判定；已有草稿只影响后续首页内容，不能跳过本轮展示。
  const shouldRunDeviceRecognition = showStartPanel;

  const startPanelOpacity = useRef(new Animated.Value(showStartPanel ? 1 : 0)).current;
  const startPanelTranslateY = useRef(new Animated.Value(showStartPanel ? 0 : 10)).current;
  const lastAutoResolvedModelRef = useRef<string | null>(null);
  const lastPrefetchedModelAssetKeyRef = useRef<string | null>(null);
  const matchingDeviceRef = useRef(false);
  const launchingDesignRef = useRef(false);
  const draftCreatedRef = useRef(false);
  const activeDeviceCheckPromiseRef = useRef<Promise<Awaited<ReturnType<typeof resolveSupportedDeviceByModel>>> | null>(null);
  const recognitionAnimationWasShownRef = useRef(false);
  const recognitionAnimationReadyRef = useRef(false);
  const recognitionFailureShownRef = useRef(false);

  useEffect(() => {
    if (animationDecisionReady) {
      return;
    }

    let cancelled = false;

    void shouldShowDeviceRecognitionAnimationThisLaunch().then((shouldShow) => {
      if (cancelled) {
        return;
      }

      recognitionAnimationWasShownRef.current = shouldShow;
      setShowRecognitionAnimation(shouldShow);
      setAnimationDecisionReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [animationDecisionReady]);

  // 面板动画
  useEffect(() => {
    if (shouldShowEntryPanel) {
      setShouldRenderStartPanel(true);
      startPanelOpacity.stopAnimation();
      startPanelTranslateY.stopAnimation();
      startPanelOpacity.setValue(0);
      startPanelTranslateY.setValue(10);

      Animated.parallel([
        Animated.timing(startPanelOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(startPanelTranslateY, {
          toValue: 0,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    if (!shouldRenderStartPanel) {
      return;
    }

    startPanelOpacity.stopAnimation();
    startPanelTranslateY.stopAnimation();

    Animated.parallel([
      Animated.timing(startPanelOpacity, {
        toValue: 0,
        duration: 120,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(startPanelTranslateY, {
        toValue: 6,
        duration: 120,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setShouldRenderStartPanel(false);
      }
    });
  }, [shouldRenderStartPanel, shouldShowEntryPanel, startPanelOpacity, startPanelTranslateY]);

  // 首页失焦后仍可能挂载，未处理的自动提示延后到返回首页。
  useFocusEffect(useCallback(() => () => {
    const sheet = getCurrentSheet();
    if (sheet === HOME_SHEET_ID.UNSUPPORTED || sheet === HOME_SHEET_ID.NOT_DETECTED) {
      recognitionFailureShownRef.current = false;
    }
    dismissHomeDeviceSheets();
  }, []));

  // 收起开始面板时重置检测。
  useEffect(() => {
    if (shouldRunDeviceRecognition) {
      draftCreatedRef.current = false;
    } else {
      dismissHomeDeviceSheets();
      lastAutoResolvedModelRef.current = null;
      lastPrefetchedModelAssetKeyRef.current = null;
      activeDeviceCheckPromiseRef.current = null;
      matchingDeviceRef.current = false;
      launchingDesignRef.current = false;
      setLaunchingDesign(false);
    }

    return () => {
      dismissHomeDeviceSheets();
    };
  }, [shouldRunDeviceRecognition]);

  // 设备检测核心函数
  const checkDeviceSupport = useCallback(async (deviceModel: string | null): Promise<Awaited<ReturnType<typeof resolveSupportedDeviceByModel>> | null> => {
    if (launchingDesignRef.current) {
      return null;
    }

    if (matchingDeviceRef.current && activeDeviceCheckPromiseRef.current) {
      return activeDeviceCheckPromiseRef.current;
    }

    matchingDeviceRef.current = true;
    setDeviceSupportStatus('checking');

    const checkPromise = resolveSupportedDeviceByModel(deviceModel);
    activeDeviceCheckPromiseRef.current = checkPromise;

    try {
      const result = await checkPromise;

      if (result.status === 'supported') {
        setResolvedSupportedDevice(result.matched);
        setUnsupportedDeviceModel(null);
        setDeviceSupportStatus('supported');
        const modelAssetKey = [
          result.matched.model.id,
          result.matched.model.name,
          result.matched.model.caseBaseImageUri,
          result.matched.model.caseBackImageUri,
          result.matched.model.caseLineImageUri,
          result.matched.model.caseMaskImageUri,
          result.matched.model.caseModelGlbUri,
        ].join('|');

        if (lastPrefetchedModelAssetKeyRef.current !== modelAssetKey) {
          lastPrefetchedModelAssetKeyRef.current = modelAssetKey;
          void prefetchDeviceModelAssets(result.matched.model, 'normal');
          void prefetchCatalogSelectionAssets('normal');
        }
        // 机型支持时不弹窗
        return result;
      }

      setResolvedSupportedDevice(null);

      if (result.status === 'unsupported') {
        const detectedIdentity = formatDeviceIdentityDisplayName(
          result.deviceModel,
          result.deviceBrand
        );
        setUnsupportedDeviceModel(detectedIdentity || null);
        setDeviceSupportStatus('unsupported');
        return result;
      }

      setUnsupportedDeviceModel(null);
      setDeviceSupportStatus('not-detected');
      return result;
    } finally {
      matchingDeviceRef.current = false;
      activeDeviceCheckPromiseRef.current = null;
    }
  }, []);

  // 处理待执行的设备检测（首次进入时触发）以及静默检测
  useEffect(() => {
    if (!shouldRunDeviceRecognition) {
      return;
    }

    if (getCurrentSheet() !== null) {
      return;
    }

    // 静默检测
    const currentResolveKey = currentDeviceModel ?? '__null__';
    if (lastAutoResolvedModelRef.current === currentResolveKey) {
      return;
    }

    lastAutoResolvedModelRef.current = currentResolveKey;
    setResolvedSupportedDevice(null);
    void checkDeviceSupport(currentDeviceModel);
  }, [checkDeviceSupport, currentDeviceModel, currentSheet, shouldRunDeviceRecognition]);

  useEffect(() => {
    if (
      !isFocused ||
      !showStartPanel ||
      !recognitionAnimationDismissed ||
      !recognitionAnimationWasShownRef.current ||
      recognitionFailureShownRef.current ||
      getCurrentSheet() !== null
    ) {
      return;
    }

    if (deviceSupportStatus === 'unsupported') {
      recognitionFailureShownRef.current = true;
      requestSheet(HOME_SHEET_ID.UNSUPPORTED);
      return;
    }

    if (deviceSupportStatus === 'not-detected') {
      recognitionFailureShownRef.current = true;
      requestSheet(HOME_SHEET_ID.NOT_DETECTED);
    }
  }, [currentSheet, deviceSupportStatus, isFocused, recognitionAnimationDismissed, showStartPanel]);

  // 创建草稿
  const createDraftFromMatchedModel = useCallback(async (brand: CatalogBrand, model: CatalogModel) => {
    // 使用 ref 防止连点
    if (launchingDesignRef.current || draftCreatedRef.current) {
      return;
    }

    launchingDesignRef.current = true;
    setLaunchingDesign(true);

    try {
      const nextDraft = await createDraftFromSupportedDevice(brand, model);
      draftCreatedRef.current = true;
      onDraftCreated(nextDraft);
    } catch (error) {
      debugLog(
        'home-entry',
        'create draft from matched model failed',
        {
          brandId: brand.id,
          modelId: model.id,
          message: error instanceof Error ? error.message : String(error),
        },
        'error'
      );
      showGlobalToast('创建设计失败，请稍后重试');
    } finally {
      launchingDesignRef.current = false;
      setLaunchingDesign(false);
    }
  }, [onDraftCreated]);

  // 开始创作按钮处理：只使用已经静默匹配完成的结果，未知时立刻走未识别链路。
  const handleStartCreate = useCallback(async (deviceModel: string | null) => {
    // 防连点：正在创建时直接返回；正在静默检测时会复用检测结果继续处理本次点击。
    if (launchingDesignRef.current || draftCreatedRef.current) {
      return;
    }

    if (getCurrentSheet() !== null) {
      return;
    }

    if (deviceSupportStatus === 'unsupported') {
      requestSheet(HOME_SHEET_ID.UNSUPPORTED);
      return;
    }

    if (deviceSupportStatus === 'not-detected') {
      requestSheet(HOME_SHEET_ID.NOT_DETECTED);
      return;
    }

    // 机型已支持，直接创建草稿
    if (resolvedSupportedDevice) {
      await createDraftFromMatchedModel(resolvedSupportedDevice.brand, resolvedSupportedDevice.model);
      return;
    }

    setUnsupportedDeviceModel(deviceModel);
    requestSheet(deviceModel ? HOME_SHEET_ID.UNSUPPORTED : HOME_SHEET_ID.NOT_DETECTED);
  }, [
    createDraftFromMatchedModel,
    deviceSupportStatus,
    resolvedSupportedDevice,
  ]);

  const handleCloseDeviceSheet = useCallback(() => {
    dismissSheet();
  }, []);

  const handleDesignOtherModel = useCallback(() => {
    dismissSheet();
    requestAnimationFrame(() => router.push('/select-device-model'));
  }, [router]);

  const handleRegisterDeviceModelEntry = useCallback(() => {
    dismissSheet();
    requestAnimationFrame(() => router.push('/missing-device-model'));
  }, [router]);

  const handleRecognitionAnimationReady = useCallback(() => {
    if (recognitionAnimationReadyRef.current) {
      return;
    }

    recognitionAnimationReadyRef.current = true;
  }, []);

  const isWorking = launchingDesign;
  const recognitionAnimationWidth = Math.min(screenWidth * 0.96, scaleSize(356));
  const recognitionAnimationHeight = recognitionAnimationWidth / (600 / 681);
  const recognitionAnimationTop = Math.max((screenHeight - recognitionAnimationHeight) / 2, 0);
  const recognitionAnimationLeft = Math.max((screenWidth - recognitionAnimationWidth) / 2, 0);

  return (
    <>
      {showRecognitionAnimation ? (
        <View
          pointerEvents="auto"
          onMoveShouldSetResponder={() => true}
          onStartShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: '#FFFFFF',
            zIndex: HOME_ENTRY_OVERLAY_Z_INDEX + 1,
            elevation: HOME_ENTRY_OVERLAY_Z_INDEX + 1,
          }}>
          <HomeDeviceRecognitionAnimation
            width={recognitionAnimationWidth}
            height={recognitionAnimationHeight}
            top={recognitionAnimationTop}
            left={recognitionAnimationLeft}
            onReady={handleRecognitionAnimationReady}
            onDismissed={() => {
              void commitDeviceRecognitionAnimationShownThisLaunch().catch(() => undefined);
              setShowRecognitionAnimation(false);
              setRecognitionAnimationDismissed(true);
            }}
          />
        </View>
      ) : null}
      {shouldRenderStartPanel ? (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: tabBarReservedHeight,
            left: 0,
            zIndex: HOME_ENTRY_OVERLAY_Z_INDEX,
            elevation: HOME_ENTRY_OVERLAY_Z_INDEX,
            opacity: startPanelOpacity,
            transform: [{ translateY: startPanelTranslateY }],
          }}>
          <View
            style={{
              flex: 1,
              backgroundColor: '#FFFFFF',
              justifyContent: 'center',
            }}>
            <HomeStartPanel
              onStartPress={(deviceModel) => {
                void handleStartCreate(deviceModel);
              }}
              currentDeviceModel={currentDeviceModel}
              currentModelDrawImageUri={resolvedSupportedDevice?.model.caseLineImageUri ?? null}
              showRecognitionAnimation={false}
              recognitionAnimationDecisionPending={!animationDecisionReady}
              hidePhoneImage={
                recognitionAnimationWasShownRef.current &&
                  recognitionAnimationDismissed &&
                  deviceSupportStatus === 'checking' &&
                  !resolvedSupportedDevice
              }
            />

            {isWorking ? (
              <View
                pointerEvents="auto"
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  backgroundColor: 'rgba(255,255,255,0.92)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <View
                  style={{
                    width: scaleSize(76),
                    height: scaleSize(76),
                    borderRadius: scaleSize(18),
                    backgroundColor: '#FFFFFF',
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: '#000000',
                    shadowOpacity: 0.06,
                    shadowRadius: scaleSize(20),
                    shadowOffset: { width: 0, height: scaleSize(8) },
                    elevation: 4,
                  }}>
                  <ActivityIndicator size="small" color="#222222" />
                </View>
                <View
                  style={{
                    marginTop: scaleSize(14),
                    paddingHorizontal: scaleSize(14),
                    paddingVertical: scaleSize(8),
                    borderRadius: scaleSize(16),
                    backgroundColor: '#FFFFFF',
                  }}>
                  <Animated.Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(13),
                      fontWeight: '500',
                    }}>
                    {launchingDesign ? '正在创建设计...' : '正在匹配机型...'}
                  </Animated.Text>
                </View>
              </View>
            ) : null}
          </View>
        </Animated.View>
      ) : null}

      <UnsupportedDeviceSheet
        visible={isFocused && isVisible(HOME_SHEET_ID.UNSUPPORTED)}
        currentModel={unsupportedDeviceModelOverride ?? unsupportedDeviceModel ?? '未识别机型'}
        onClose={handleCloseDeviceSheet}
        onRegisterModel={handleRegisterDeviceModelEntry}
        onDesignOtherModel={handleDesignOtherModel}
      />
      <DeviceNotDetectedSheet
        visible={isFocused && isVisible(HOME_SHEET_ID.NOT_DETECTED)}
        onClose={handleCloseDeviceSheet}
        onSelectModel={handleDesignOtherModel}
      />
    </>
  );
}
