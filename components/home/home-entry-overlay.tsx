import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, View } from 'react-native';
import * as Device from 'expo-device';

import { DeviceNotDetectedSheet } from '@/components/home/device-not-detected-sheet';
import { HomeStartPanel } from '@/components/home/home-start-panel';
import { UnsupportedDeviceSheet } from '@/components/home/unsupported-device-sheet';
import { listCatalogBrands, listCatalogModelsByBrand, type CatalogBrand, type CatalogModel } from '@/features/catalog';
import {
  createDiyDraft,
  setActiveDiyDraftId,
  updateDraftProductSelection,
} from '@/features/diy-editor/repository';
import {
  getDeviceModelMatchKeys,
  normalizeDeviceBrandForMatch,
  normalizeDeviceModelForMatch,
} from '@/utils/normalize-device-model';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useCurrentDeviceModel } from '@/hooks/use-current-device-model';
import { useLaunchGates } from '@/hooks/use-launch-gates';

type HomeEntryOverlayProps = {
  /** 是否显示首页空态开始面板。 */
  showStartPanel: boolean;
};

type ResolvedSupportedDevice = {
  brand: CatalogBrand;
  model: CatalogModel;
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
  const { isReady: launchGatesReady, privacyAccepted } = useLaunchGates();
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
  const startPanelOpacity = useRef(new Animated.Value(showStartPanel ? 1 : 0)).current;
  const startPanelTranslateY = useRef(new Animated.Value(showStartPanel ? 0 : 10)).current;
  const lastAutoResolvedModelRef = useRef<string | null>(null);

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
    const modelAssets = {
      caseBaseImageUri: model.caseBaseImageUri ?? model.caseBackImageUri ?? model.iconUri,
      caseBackImageUri: model.caseBackImageUri ?? model.caseBaseImageUri ?? model.iconUri,
      caseLineImageUri: model.caseLineImageUri,
      caseMaskImageUri: model.caseMaskImageUri,
      caseModelGlbUri: model.caseModelGlbUri,
    };

    try {
      const nextDraft = await createDiyDraft({
        modelName: model.name,
        brandName: brand.label,
        brandLogoUri: brand.logoUri,
        ...modelAssets,
      });

      await updateDraftProductSelection(nextDraft.draftId, {
        brandId: brand.id,
        brandLogoUri: brand.logoUri,
        modelId: model.id,
        ...modelAssets,
      });
      await setActiveDiyDraftId(nextDraft.draftId);
      router.push({
        pathname: '/home',
        params: {
          draftId: nextDraft.draftId,
          model: nextDraft.product.modelName,
          brand: nextDraft.product.brandName,
        },
      });
    } finally {
      setLaunchingDesign(false);
    }
  };

  const resolveCurrentDeviceSupport = useCallback(async (deviceModel: string | null) => {
    const normalizedDeviceBrand = normalizeDeviceBrandForMatch(Device.brand ?? Device.manufacturer);
    const deviceModelMatchKeys = getDeviceModelMatchKeys(deviceModel, {
      brand: normalizedDeviceBrand,
    });

    if (deviceModelMatchKeys.size === 0) {
      return { status: 'not-detected' as const };
    }

    const nextBrands = await listCatalogBrands();
    const hasBrandCandidate = nextBrands.some((brand) => {
      const normalizedCatalogBrand = normalizeDeviceBrandForMatch(brand.label);
      return Boolean(normalizedDeviceBrand && normalizedCatalogBrand && normalizedCatalogBrand === normalizedDeviceBrand);
    });

    if (normalizedDeviceBrand && !hasBrandCandidate) {
      return { status: 'not-detected' as const };
    }

    for (const brand of nextBrands) {
      const normalizedCatalogBrand = normalizeDeviceBrandForMatch(brand.label);

      if (
        normalizedDeviceBrand &&
        normalizedCatalogBrand &&
        normalizedCatalogBrand !== normalizedDeviceBrand
      ) {
        continue;
      }

      const models = await listCatalogModelsByBrand(brand);
      const matchedModel = models.find(
        (model) => deviceModelMatchKeys.has(normalizeDeviceModelForMatch(model.name))
      );

      if (matchedModel) {
        return {
          status: 'supported' as const,
          matched: {
            brand,
            model: matchedModel,
          },
        };
      }
    }

    return {
      status: 'unsupported' as const,
      deviceModel,
    };
  }, []);

  const handleResolveEntryState = useCallback(async (deviceModel: string | null, options?: { openSheet?: boolean }) => {
    if (matchingDevice || launchingDesign) {
      return;
    }

    setMatchingDevice(true);
    setDeviceSupportStatus('checking');

    try {
      const result = await resolveCurrentDeviceSupport(deviceModel);

      if (result.status === 'supported') {
        setResolvedSupportedDevice(result.matched);
        setUnsupportedDeviceModel(null);
        setActiveDeviceSheet(null);
        setDeviceSupportStatus('supported');
        return;
      }

      setResolvedSupportedDevice(null);

      if (result.status === 'unsupported') {
        setUnsupportedDeviceModel(result.deviceModel ?? null);
        setDeviceSupportStatus('unsupported');
        if (options?.openSheet) {
          setActiveDeviceSheet('unsupported');
        }
        return;
      }

      setUnsupportedDeviceModel(null);
      setDeviceSupportStatus('not-detected');
      if (options?.openSheet) {
        setActiveDeviceSheet('not-detected');
      }
    } finally {
      setMatchingDevice(false);
    }
  }, [launchingDesign, matchingDevice, resolveCurrentDeviceSupport]);

  useEffect(() => {
    if (!showStartPanel || !launchGatesReady || !privacyAccepted) {
      lastAutoResolvedModelRef.current = null;
      setActiveDeviceSheet(null);
      return;
    }

    const currentResolveKey = currentDeviceModel ?? '__null__';

    if (lastAutoResolvedModelRef.current === currentResolveKey) {
      return;
    }

    lastAutoResolvedModelRef.current = currentResolveKey;
    void handleResolveEntryState(currentDeviceModel, { openSheet: true });
  }, [currentDeviceModel, handleResolveEntryState, launchGatesReady, privacyAccepted, showStartPanel]);

  const handleStartCreate = async (deviceModel: string | null) => {
    if (!launchGatesReady || !privacyAccepted) {
      return;
    }

    if (deviceSupportStatus === 'unsupported' || deviceSupportStatus === 'not-detected') {
      setActiveDeviceSheet(deviceSupportStatus === 'unsupported' ? 'unsupported' : 'not-detected');
      return;
    }

    if (resolvedSupportedDevice) {
      await createDraftFromMatchedModel(resolvedSupportedDevice.brand, resolvedSupportedDevice.model);
      return;
    }

    await handleResolveEntryState(deviceModel, { openSheet: true });
  };

  /**
   * 关闭设备相关弹层。
   */
  const handleCloseDeviceSheet = () => {
    setActiveDeviceSheet(null);
  };

  /**
   * 进入机型选择页继续创作其他型号。
   */
  const handleDesignOtherModel = () => {
    setActiveDeviceSheet(null);
    requestAnimationFrame(() => router.push('/select-device-model'));
  };

  /**
   * 手动打开机型选择页。
   */
  const handleSelectDeviceModel = () => {
    setActiveDeviceSheet(null);
    requestAnimationFrame(() => router.push('/select-device-model'));
  };

  /**
   * 进入缺少机型登记页。
   */
  const handleRegisterDeviceModelEntry = () => {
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
              disabled={matchingDevice || launchingDesign || deviceSupportStatus === 'checking'}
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
              </View>
            ) : null}
          </View>
        </Animated.View>
      ) : null}

      <UnsupportedDeviceSheet
        visible={activeDeviceSheet === 'unsupported'}
        currentModel={unsupportedDeviceModel ?? '未识别机型'}
        onClose={handleCloseDeviceSheet}
        onRegisterModel={handleRegisterDeviceModelEntry}
        onDesignOtherModel={handleDesignOtherModel}
      />
      <DeviceNotDetectedSheet
        visible={activeDeviceSheet === 'not-detected'}
        onClose={handleCloseDeviceSheet}
        onSelectModel={handleSelectDeviceModel}
      />
    </>
  );
}
