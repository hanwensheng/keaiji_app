import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, View } from 'react-native';
import { exitApp } from 'keaiji-exit-app';

import { DeviceNotDetectedSheet } from '@/components/home/device-not-detected-sheet';
import { HomeStartPanel } from '@/components/home/home-start-panel';
import { UnsupportedDeviceSheet } from '@/components/home/unsupported-device-sheet';
import { PrivacyConsentModal } from '@/components/onboarding/privacy-consent-modal';
import type { CatalogBrand, CatalogModel } from '@/features/catalog';
import {
  createDraftFromSupportedDevice,
  resolveSupportedDeviceByModel,
  type ResolvedSupportedDevice,
} from '@/features/device/supported-device-draft';
import {
  useSheetQueue,
  dismissSheet,
  requestSheet,
  clearSheetQueue,
} from '@/features/sheet-queue';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useCurrentDeviceModel } from '@/hooks/use-current-device-model';
import { useLaunchGates } from '@/hooks/use-launch-gates';

const SHEET_ID = {
  PRIVACY: 'privacy-consent',
  UNSUPPORTED: 'device-unsupported',
  NOT_DETECTED: 'device-not-detected',
} as const;

type HomeEntryOverlayProps = {
  showStartPanel: boolean;
};

/**
 * 首页入口覆盖层。
 *
 * 链路说明：
 * 1. 首次进入（无隐私同意）：显示隐私弹窗 → 同意后立即检测机型并弹窗
 * 2. 非首次进入（已同意隐私）：静默检测机型，点击开始创作时根据结果决定弹窗或创建草稿
 * 3. 开始创作：机型支持则创建草稿（防连点），不支持则弹对应弹窗
 */
export function HomeEntryOverlay({ showStartPanel }: HomeEntryOverlayProps) {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const currentDeviceModel = useCurrentDeviceModel();
  const { isReady: launchGatesReady, privacyAccepted, acceptPrivacy } = useLaunchGates();
  const { current: currentSheet, isVisible } = useSheetQueue();

  const [shouldRenderStartPanel, setShouldRenderStartPanel] = useState(showStartPanel);
  const [unsupportedDeviceModel, setUnsupportedDeviceModel] = useState<string | null>(null);
  const [matchingDevice, setMatchingDevice] = useState(false);
  const [launchingDesign, setLaunchingDesign] = useState(false);
  const [deviceSupportStatus, setDeviceSupportStatus] = useState<
    'idle' | 'checking' | 'supported' | 'unsupported' | 'not-detected'
  >('idle');
  const [resolvedSupportedDevice, setResolvedSupportedDevice] = useState<ResolvedSupportedDevice | null>(null);

  const startPanelOpacity = useRef(new Animated.Value(showStartPanel ? 1 : 0)).current;
  const startPanelTranslateY = useRef(new Animated.Value(showStartPanel ? 0 : 10)).current;
  const lastAutoResolvedModelRef = useRef<string | null>(null);
  const matchingDeviceRef = useRef(false);
  const launchingDesignRef = useRef(false);
  const pendingDeviceCheckRef = useRef<{ deviceModel: string | null; openSheet: boolean } | null>(null);

  // 面板动画
  useEffect(() => {
    if (showStartPanel) {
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
  }, [showStartPanel, shouldRenderStartPanel, startPanelOpacity, startPanelTranslateY]);

  // 首次进入时显示隐私弹窗
  useEffect(() => {
    if (!showStartPanel || !launchGatesReady) {
      clearSheetQueue();
      lastAutoResolvedModelRef.current = null;
      pendingDeviceCheckRef.current = null;
      return;
    }

    if (!privacyAccepted) {
      requestSheet(SHEET_ID.PRIVACY);
    }
  }, [showStartPanel, launchGatesReady, privacyAccepted]);

  // 设备检测核心函数
  const checkDeviceSupport = useCallback(async (deviceModel: string | null, openSheet: boolean): Promise<Awaited<ReturnType<typeof resolveSupportedDeviceByModel>> | null> => {
    if (matchingDeviceRef.current || launchingDesignRef.current) {
      return null;
    }

    matchingDeviceRef.current = true;
    setMatchingDevice(true);
    setDeviceSupportStatus('checking');

    try {
      const result = await resolveSupportedDeviceByModel(deviceModel);

      if (result.status === 'supported') {
        setResolvedSupportedDevice(result.matched);
        setUnsupportedDeviceModel(null);
        setDeviceSupportStatus('supported');
        // 机型支持时不弹窗
        return result;
      }

      setResolvedSupportedDevice(null);

      if (result.status === 'unsupported') {
        setUnsupportedDeviceModel(result.deviceModel ?? null);
        setDeviceSupportStatus('unsupported');
        if (openSheet) {
          requestSheet(SHEET_ID.UNSUPPORTED);
        }
        return result;
      }

      // not-detected
      setUnsupportedDeviceModel(null);
      setDeviceSupportStatus('not-detected');
      if (openSheet) {
        requestSheet(SHEET_ID.NOT_DETECTED);
      }
      return result;
    } finally {
      matchingDeviceRef.current = false;
      setMatchingDevice(false);
    }
  }, []);

  // 处理待执行的设备检测（隐私同意后触发）
  useEffect(() => {
    if (!showStartPanel || !launchGatesReady || !privacyAccepted) {
      return;
    }

    // 有弹窗显示时不执行
    if (currentSheet !== null) {
      return;
    }

    // 检查是否有待执行的检测任务
    const pending = pendingDeviceCheckRef.current;
    if (pending) {
      pendingDeviceCheckRef.current = null;
      void checkDeviceSupport(pending.deviceModel, pending.openSheet);
      return;
    }

    // 静默检测（非首次进入，已同意隐私）
    const currentResolveKey = currentDeviceModel ?? '__null__';
    if (lastAutoResolvedModelRef.current === currentResolveKey) {
      return;
    }

    lastAutoResolvedModelRef.current = currentResolveKey;
    // 静默检测不弹窗，等用户点开始创作再弹
    void checkDeviceSupport(currentDeviceModel, false);
  }, [checkDeviceSupport, currentDeviceModel, currentSheet, launchGatesReady, privacyAccepted, showStartPanel]);

  // 创建草稿
  const createDraftFromMatchedModel = useCallback(async (brand: CatalogBrand, model: CatalogModel) => {
    // 使用 ref 防止连点
    if (launchingDesignRef.current) {
      return;
    }

    launchingDesignRef.current = true;
    setLaunchingDesign(true);

    try {
      const nextDraft = await createDraftFromSupportedDevice(brand, model);
      router.push({
        pathname: '/home',
        params: {
          draftId: nextDraft.draftId,
          model: nextDraft.product.modelName,
          brand: nextDraft.product.brandName,
        },
      });
    } catch (error) {
      launchingDesignRef.current = false;
      setLaunchingDesign(false);
      throw error;
    }
  }, [router]);

  // 开始创作按钮处理
  const handleStartCreate = useCallback(async (deviceModel: string | null) => {
    // 基础条件检查
    if (!launchGatesReady || !privacyAccepted || currentSheet !== null) {
      return;
    }

    // 防连点：正在创建或正在检测时直接返回
    if (launchingDesignRef.current || matchingDeviceRef.current) {
      return;
    }

    // 根据已知状态决定行为
    if (deviceSupportStatus === 'unsupported') {
      requestSheet(SHEET_ID.UNSUPPORTED);
      return;
    }

    if (deviceSupportStatus === 'not-detected') {
      requestSheet(SHEET_ID.NOT_DETECTED);
      return;
    }

    // 机型已支持，直接创建草稿
    if (resolvedSupportedDevice) {
      await createDraftFromMatchedModel(resolvedSupportedDevice.brand, resolvedSupportedDevice.model);
      return;
    }

    // 状态未知，需要检测
    const result = await checkDeviceSupport(deviceModel, true);

    // 只有检测结果为支持时才创建草稿
    if (result?.status === 'supported') {
      await createDraftFromMatchedModel(result.matched.brand, result.matched.model);
    }
    // unsupported 和 not-detected 已经在 checkDeviceSupport 中弹窗了
  }, [
    checkDeviceSupport,
    createDraftFromMatchedModel,
    currentSheet,
    deviceSupportStatus,
    launchGatesReady,
    privacyAccepted,
    resolvedSupportedDevice,
  ]);

  // 隐私弹窗同意处理
  const handlePrivacyAccept = useCallback(async () => {
    // 先记录待执行的设备检测任务
    pendingDeviceCheckRef.current = { deviceModel: currentDeviceModel, openSheet: true };

    // 关闭隐私弹窗
    dismissSheet(SHEET_ID.PRIVACY);

    try {
      // 持久化隐私同意状态
      await acceptPrivacy();
      // acceptPrivacy 完成后，privacyAccepted 变为 true
      // useEffect 会检测到 pendingDeviceCheckRef 并执行设备检测
    } catch {
      // 失败时清除待执行任务，重新显示隐私弹窗
      pendingDeviceCheckRef.current = null;
      requestSheet(SHEET_ID.PRIVACY);
    }
  }, [acceptPrivacy, currentDeviceModel]);

  const handlePrivacyReject = useCallback(() => {
    exitApp();
  }, []);

  const handleOpenPrivacyAgreement = useCallback(() => {
    router.push('/service-agreement');
    requestAnimationFrame(() => dismissSheet(SHEET_ID.PRIVACY));
  }, [router]);

  const handleOpenPrivacyPolicy = useCallback(() => {
    router.push('/privacy-policy');
    requestAnimationFrame(() => dismissSheet(SHEET_ID.PRIVACY));
  }, [router]);

  const handleCloseDeviceSheet = useCallback(() => {
    dismissSheet();
  }, []);

  const handleDesignOtherModel = useCallback(() => {
    dismissSheet();
    requestAnimationFrame(() => router.push('/select-device-model'));
  }, [router]);

  const handleSelectDeviceModel = useCallback(() => {
    dismissSheet();
    requestAnimationFrame(() => router.push('/select-device-model'));
  }, [router]);

  const handleRegisterDeviceModelEntry = useCallback(() => {
    dismissSheet();
    requestAnimationFrame(() => router.push('/missing-device-model'));
  }, [router]);

  const isWorking = matchingDevice || launchingDesign;
  const isDisabled = isWorking || deviceSupportStatus === 'checking' || currentSheet !== null;

  return (
    <>
      {shouldRenderStartPanel ? (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            zIndex: 40,
            elevation: 12,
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
              disabled={isDisabled}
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
                      lineHeight: scaleSize(18),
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
        visible={isVisible(SHEET_ID.UNSUPPORTED)}
        currentModel={unsupportedDeviceModel ?? '未识别机型'}
        onClose={handleCloseDeviceSheet}
        onRegisterModel={handleRegisterDeviceModelEntry}
        onDesignOtherModel={handleDesignOtherModel}
      />
      <DeviceNotDetectedSheet
        visible={isVisible(SHEET_ID.NOT_DETECTED)}
        onClose={handleCloseDeviceSheet}
        onSelectModel={handleSelectDeviceModel}
      />
      <PrivacyConsentModal
        visible={isVisible(SHEET_ID.PRIVACY)}
        onReject={handlePrivacyReject}
        onAccept={handlePrivacyAccept}
        onOpenAgreement={handleOpenPrivacyAgreement}
        onOpenPrivacy={handleOpenPrivacyPolicy}
      />
    </>
  );
}
