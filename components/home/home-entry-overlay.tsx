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
import { useDesignScale } from '@/hooks/use-design-scale';
import { useCurrentDeviceModel } from '@/hooks/use-current-device-model';
import { useLaunchGates } from '@/hooks/use-launch-gates';

type HomeEntryOverlayProps = {
  /** 是否显示首页空态开始面板。 */
  showStartPanel: boolean;
};

/**
 * 首页入口覆盖层。
 * 承接首页空态开始面板与设备识别弹层，
 * 现在作为 `home` 页面的覆盖层使用，而不再单独充当一个页面。
 */
export function HomeEntryOverlay({ showStartPanel }: HomeEntryOverlayProps) {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const currentDeviceModel = useCurrentDeviceModel();
  const { isReady: launchGatesReady, privacyAccepted, acceptPrivacy } = useLaunchGates();
  const [shouldRenderStartPanel, setShouldRenderStartPanel] = useState(showStartPanel);
  const [activeDeviceSheet, setActiveDeviceSheet] = useState<
    'unsupported' | 'not-detected' | null
  >(null);
  const [unsupportedDeviceModel, setUnsupportedDeviceModel] = useState<string | null>(null);
  const [matchingDevice, setMatchingDevice] = useState(false);
  const [launchingDesign, setLaunchingDesign] = useState(false);
  const [deviceSupportStatus, setDeviceSupportStatus] = useState<
    'idle' | 'checking' | 'supported' | 'unsupported' | 'not-detected'
  >('idle');
  const [resolvedSupportedDevice, setResolvedSupportedDevice] = useState<ResolvedSupportedDevice | null>(null);
  const [pendingDeviceSheet, setPendingDeviceSheet] = useState<'unsupported' | 'not-detected' | null>(null);
  const [closingPrivacySheet, setClosingPrivacySheet] = useState(false);
  const [privacySheetLock, setPrivacySheetLock] = useState(false);
  const startPanelOpacity = useRef(new Animated.Value(showStartPanel ? 1 : 0)).current;
  const startPanelTranslateY = useRef(new Animated.Value(showStartPanel ? 0 : 10)).current;
  const lastAutoResolvedModelRef = useRef<string | null>(null);
  const startPressLockedRef = useRef(false);
  const skipNextAutoResolveAfterPrivacyAcceptRef = useRef(false);
  const acceptingPrivacyRef = useRef(false);
  const privacySheetUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [privacyConsentHidden, setPrivacyConsentHidden] = useState(false);
  const privacySheetVisible =
    shouldRenderStartPanel &&
    launchGatesReady &&
    !privacyAccepted &&
    !closingPrivacySheet &&
    !privacyConsentHidden;
  const blocksOtherSheets = privacySheetVisible || privacySheetLock;

  const clearPrivacySheetUnlockTimer = useCallback(() => {
    if (privacySheetUnlockTimerRef.current) {
      clearTimeout(privacySheetUnlockTimerRef.current);
      privacySheetUnlockTimerRef.current = null;
    }
  }, []);

  const releasePrivacySheetLock = useCallback(() => {
    clearPrivacySheetUnlockTimer();
    setClosingPrivacySheet(false);
    setPrivacySheetLock(false);
  }, [clearPrivacySheetUnlockTimer]);

  useEffect(() => {
    return () => {
      clearPrivacySheetUnlockTimer();
    };
  }, [clearPrivacySheetUnlockTimer]);

  useEffect(() => {
    if (!launchGatesReady) {
      return;
    }

    if (privacyAccepted) {
      acceptingPrivacyRef.current = false;
      setPrivacyConsentHidden(false);
      return;
    }

    if (!acceptingPrivacyRef.current && !closingPrivacySheet) {
      setPrivacyConsentHidden(false);
    }
  }, [closingPrivacySheet, launchGatesReady, privacyAccepted]);

  /**
   * 首页空态层显隐过渡。
   * 删除最后一个设计时使用轻量淡入，避免从工艺页切回空态时出现突兀闪动。
   */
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

  /**
   * 根据系统机型识别结果打开对应的设备提示弹层。
   */
  const createDraftFromMatchedModel = async (brand: CatalogBrand, model: CatalogModel) => {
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
      setLaunchingDesign(false);
      throw error;
    }
  };

  const resolveCurrentDeviceSupport = useCallback(async (deviceModel: string | null) => {
    return resolveSupportedDeviceByModel(deviceModel);
  }, []);

  const handleResolveEntryState = useCallback(async (deviceModel: string | null, options?: { openSheet?: boolean }) => {
    if (matchingDevice || launchingDesign) {
      return null;
    }

    setMatchingDevice(true);
    setDeviceSupportStatus('checking');

    try {
      const result = await resolveCurrentDeviceSupport(deviceModel);

      if (result.status === 'supported') {
        setResolvedSupportedDevice(result.matched);
        setUnsupportedDeviceModel(null);
        setPendingDeviceSheet(null);
        setActiveDeviceSheet(null);
        setDeviceSupportStatus('supported');
        return result;
      }

      setResolvedSupportedDevice(null);

      if (result.status === 'unsupported') {
        setUnsupportedDeviceModel(result.deviceModel ?? null);
        setDeviceSupportStatus('unsupported');
        if (options?.openSheet) {
          setPendingDeviceSheet('unsupported');
        }
        return result;
      }

      setUnsupportedDeviceModel(null);
      setDeviceSupportStatus('not-detected');
      if (options?.openSheet) {
        setPendingDeviceSheet('not-detected');
      }
      return result;
    } finally {
      setMatchingDevice(false);
    }
  }, [launchingDesign, matchingDevice, resolveCurrentDeviceSupport]);

  useEffect(() => {
    if (!showStartPanel || !launchGatesReady || !privacyAccepted) {
      lastAutoResolvedModelRef.current = null;
      setPendingDeviceSheet(null);
      setActiveDeviceSheet(null);
      if (!launchGatesReady) {
        releasePrivacySheetLock();
      }
      return;
    }

    if (blocksOtherSheets) {
      return;
    }

    const currentResolveKey = currentDeviceModel ?? '__null__';

    if (lastAutoResolvedModelRef.current === currentResolveKey) {
      return;
    }

    lastAutoResolvedModelRef.current = currentResolveKey;

    if (skipNextAutoResolveAfterPrivacyAcceptRef.current) {
      skipNextAutoResolveAfterPrivacyAcceptRef.current = false;
      setDeviceSupportStatus('idle');
      setResolvedSupportedDevice(null);
      setUnsupportedDeviceModel(null);
      setPendingDeviceSheet(null);
      setActiveDeviceSheet(null);
      return;
    }

    void handleResolveEntryState(currentDeviceModel, { openSheet: false });
  }, [
    blocksOtherSheets,
    currentDeviceModel,
    handleResolveEntryState,
    launchGatesReady,
    privacyAccepted,
    releasePrivacySheetLock,
    showStartPanel,
  ]);

  useEffect(() => {
    if (blocksOtherSheets) {
      setActiveDeviceSheet(null);
      return;
    }

    if (pendingDeviceSheet && activeDeviceSheet !== pendingDeviceSheet) {
      setActiveDeviceSheet(pendingDeviceSheet);
    }

    if (pendingDeviceSheet) {
      setPendingDeviceSheet(null);
    }
  }, [activeDeviceSheet, blocksOtherSheets, pendingDeviceSheet]);

  const handleStartCreate = async (deviceModel: string | null) => {
    if (
      !launchGatesReady ||
      !privacyAccepted ||
      startPressLockedRef.current ||
      activeDeviceSheet ||
      pendingDeviceSheet
    ) {
      return;
    }

    startPressLockedRef.current = true;

    try {
      if (deviceSupportStatus === 'unsupported' || deviceSupportStatus === 'not-detected') {
        setActiveDeviceSheet(deviceSupportStatus === 'unsupported' ? 'unsupported' : 'not-detected');
        return;
      }

      if (resolvedSupportedDevice) {
        await createDraftFromMatchedModel(resolvedSupportedDevice.brand, resolvedSupportedDevice.model);
        return;
      }

      const result = await handleResolveEntryState(deviceModel, { openSheet: true });

      if (result?.status === 'supported') {
        await createDraftFromMatchedModel(result.matched.brand, result.matched.model);
      }
    } finally {
      requestAnimationFrame(() => {
        startPressLockedRef.current = false;
      });
    }
  };

  /**
   * 关闭设备相关弹层。
   */
  const handleCloseDeviceSheet = () => {
    setPendingDeviceSheet(null);
    setActiveDeviceSheet(null);
  };

  /**
   * 进入机型选择页继续创作其他型号。
   */
  const handleDesignOtherModel = () => {
    setPendingDeviceSheet(null);
    setActiveDeviceSheet(null);
    requestAnimationFrame(() => router.push('/select-device-model'));
  };

  /**
   * 手动打开机型选择页。
   */
  const handleSelectDeviceModel = () => {
    setPendingDeviceSheet(null);
    setActiveDeviceSheet(null);
    requestAnimationFrame(() => router.push('/select-device-model'));
  };

  /**
   * 进入缺少机型登记页。
   */
  const handleRegisterDeviceModelEntry = () => {
    setPendingDeviceSheet(null);
    setActiveDeviceSheet(null);
    requestAnimationFrame(() => router.push('/missing-device-model'));
  };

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
              disabled={
                matchingDevice ||
                launchingDesign ||
                deviceSupportStatus === 'checking' ||
                blocksOtherSheets
              }
            />

            {matchingDevice || launchingDesign ? (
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
        visible={!blocksOtherSheets && activeDeviceSheet === 'unsupported'}
        currentModel={unsupportedDeviceModel ?? '未识别机型'}
        onClose={handleCloseDeviceSheet}
        onRegisterModel={handleRegisterDeviceModelEntry}
        onDesignOtherModel={handleDesignOtherModel}
      />
      <DeviceNotDetectedSheet
        visible={!blocksOtherSheets && activeDeviceSheet === 'not-detected'}
        onClose={handleCloseDeviceSheet}
        onSelectModel={handleSelectDeviceModel}
      />
      <PrivacyConsentModal
        visible={privacySheetVisible}
        onReject={() => exitApp()}
        onAccept={() => {
          if (closingPrivacySheet || acceptingPrivacyRef.current) {
            return;
          }
          acceptingPrivacyRef.current = true;
          setPrivacyConsentHidden(true);
          setPendingDeviceSheet(null);
          setActiveDeviceSheet(null);
          skipNextAutoResolveAfterPrivacyAcceptRef.current = true;
          setClosingPrivacySheet(true);
          setPrivacySheetLock(true);
          clearPrivacySheetUnlockTimer();
          privacySheetUnlockTimerRef.current = setTimeout(() => {
            releasePrivacySheetLock();
          }, 560);
          void acceptPrivacy().catch(() => {
            acceptingPrivacyRef.current = false;
            skipNextAutoResolveAfterPrivacyAcceptRef.current = false;
            setPrivacyConsentHidden(false);
            releasePrivacySheetLock();
          });
        }}
        onOpenAgreement={() => router.push('/service-agreement')}
        onOpenPrivacy={() => router.push('/privacy-policy')}
      />
    </>
  );
}
