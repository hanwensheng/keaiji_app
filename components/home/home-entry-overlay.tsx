import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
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
  const [shouldRenderStartPanel, setShouldRenderStartPanel] = useState(showStartPanel);
  const [activeDeviceSheet, setActiveDeviceSheet] = useState<
    'unsupported' | 'not-detected' | null
  >(null);
  const [currentDeviceModel, setCurrentDeviceModel] = useState<string | null>(null);
  const [matchingDevice, setMatchingDevice] = useState(false);
  const startPanelOpacity = useRef(new Animated.Value(showStartPanel ? 1 : 0)).current;
  const startPanelTranslateY = useRef(new Animated.Value(showStartPanel ? 0 : 10)).current;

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
    const modelAssets = {
      caseBaseImageUri: model.caseBaseImageUri ?? model.caseBackImageUri ?? model.iconUri,
      caseBackImageUri: model.caseBackImageUri ?? model.caseBaseImageUri ?? model.iconUri,
      caseLineImageUri: model.caseLineImageUri,
      caseMaskImageUri: model.caseMaskImageUri,
      caseModelGlbUri: model.caseModelGlbUri,
    };
    const nextDraft = await createDiyDraft({
      modelName: model.name,
      brandName: brand.label,
      ...modelAssets,
    });

    await updateDraftProductSelection(nextDraft.draftId, {
      brandId: brand.id,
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
  };

  const handleOpenUnsupportedDeviceSheet = async (deviceModel: string | null) => {
    if (matchingDevice) {
      return;
    }

    const normalizedDeviceBrand = normalizeDeviceBrandForMatch(Device.brand ?? Device.manufacturer);
    const deviceModelMatchKeys = getDeviceModelMatchKeys(deviceModel, {
      brand: normalizedDeviceBrand,
    });

    if (deviceModelMatchKeys.size === 0) {
      setCurrentDeviceModel(null);
      setActiveDeviceSheet('not-detected');
      return;
    }

    setMatchingDevice(true);
    try {
      const nextBrands = await listCatalogBrands();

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
          await createDraftFromMatchedModel(brand, matchedModel);
          return;
        }
      }
    } finally {
      setMatchingDevice(false);
    }

    setCurrentDeviceModel(deviceModel);
    setActiveDeviceSheet('unsupported');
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
    router.push('/select-device-model');
  };

  /**
   * 手动打开机型选择页。
   */
  const handleSelectDeviceModel = () => {
    setActiveDeviceSheet(null);
    router.push('/select-device-model');
  };

  /**
   * 进入缺少机型登记页。
   */
  const handleRegisterDeviceModelEntry = () => {
    setActiveDeviceSheet(null);
    router.push('/missing-device-model');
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
              onStartPress={handleOpenUnsupportedDeviceSheet}
            />
          </View>
        </Animated.View>
      ) : null}

      <UnsupportedDeviceSheet
        visible={activeDeviceSheet === 'unsupported'}
        currentModel={currentDeviceModel ?? '未识别机型'}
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
