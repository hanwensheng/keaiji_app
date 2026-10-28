import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ImageResizeMode, ImageSourcePropType } from 'react-native';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import { getAccessToken } from '@/api';
import type { ReactNode } from 'react';
import { DraftThumbnail } from '@/components/home/draft-thumbnail';
import { HOME_SHEET_ID, HomeEntryOverlay } from '@/components/home/home-entry-overlay';
import { HomeDraftSubmit } from './diy/workspace/submit/home-draft-submit';
import { MyDesignsPanel, type MyDesignCardItem } from '@/components/home/my-designs-panel';
import { SelectionPageShell } from '@/components/select/selection-page-shell';
import {
  EFFECT_OPTIONS,
  MATERIAL_OPTIONS,
  getOptionTitleByKey,
} from '@/components/select/select-options';
import { ConfirmActionSheet } from '@/components/ui/confirm-action-sheet';
import { DraftDeleteDialogModal } from '@/components/select/draft-delete-dialog-modal';
import { showGlobalToast } from '@/components/ui/toast-service';
import {
  listCatalogBrands,
  listCatalogEffects,
  listCatalogMaterials,
  type CatalogBrand,
  type CatalogEffect,
  type CatalogMaterial,
} from '@/features/catalog';
import { createDraftFromSupportedDevice, resolveSupportedDeviceByModel } from '@/features/device/supported-device-draft';
import {
  clearActiveDiyDraftId,
  deleteDiyDraft,
  loadDiyDraft,
  getDiyDraftSessionVersion,
  subscribeToDiyDraftSession,
  isDiyDraftSessionReady,
  prepareGuestDiyLogin,
  readDiyDraftIndex,
  resolveDiyDraftSession,
  setActiveDiyDraftId,
} from '@/features/diy/draft';
import { warmDiyDraftPreview, handoffDiyDraftPreview } from '@/features/diy/image/draft-preview-warmup';
import { buildDiyPreviewTextures, createPreviewSession } from '@/features/diy/preview/session';
import type { DiyDraft, DiyDraftIndexItem, DiyDraftSummary } from '@/features/diy/document/types';
import {
  hasDiyPreviewContent,
  shouldShowDiyRingLayer,
} from '@/features/diy/document/queries';
import { useCurrentDeviceModel } from '@/hooks/use-current-device-model';
import { deleteUserDesignById, loadUserDesigns } from '@/features/my-designs';
import { loadCachedOrderRecords } from '@/features/order';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useRequireLogin } from '@/hooks/use-require-login';
import { requestSheet } from '@/features/sheet-queue';
import { formatDeviceIdentityDisplayName } from '@/utils/normalize-device-model';

/**
 * 工艺页步骤卡片属性。
 */
type StepCardProps = {
  /** 步骤序号。 */
  index: string;
  /** 步骤标题。 */
  title: string;
  /** 默认提示文案。 */
  subtitle: string;
  /** 当前已选值。 */
  value?: string;
  /** 是否高亮展示。 */
  active?: boolean;
  /** 是否显示左侧预览图。 */
  showPreview?: boolean;
  /** 自定义预览图。 */
  previewSource?: ImageSourcePropType;
  previewContent?: ReactNode;
  /** 预览图填充方式。 */
  previewResizeMode?: ImageResizeMode;
  /** 选中后展示在预览态下的补充说明。 */
  selectedDescription?: string;
  /** 第二行说明。 */
  secondaryValue?: string;
  /** 点击卡片时触发。 */
  onPress: () => void;
  /** 点击右侧预览图时触发。 */
  onPressPreview?: () => void;
  /** 设计稿缩放函数。 */
  scaleSize: (value: number) => number;
};

const SELECT_CRAFT_CONTENT_TOP_PADDING = 16;
const STEP_CARD_HEIGHT = 146;
const STEP_PREVIEW_VERTICAL_INSET = 26;
const MY_DESIGNS_TAB_ID = '__my_designs__';
const HOME_TAB_BAR_FLOATING_HEIGHT = 60;
const HOME_TAB_BAR_TOP_PADDING = 8;
const CRAFT_ACTION_TAB_BAR_GAP = 10;
const HOME_DEVICE_RESOLVE_TIMEOUT_MS = 5000;
const HOME_360_VIEW_IMAGE = require('../../../assets/images/ui/home-360-view.png');
const HOME_STEP_CHEVRON_IMAGE = require('../../../assets/images/ui/home-step-chevron.png');

async function resolveSupportedDeviceWithTimeout(deviceModel: string | null) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      resolveSupportedDeviceByModel(deviceModel),
      new Promise<{ status: 'not-detected' }>((resolve) => {
        timeoutId = setTimeout(
          () => resolve({ status: 'not-detected' }),
          HOME_DEVICE_RESOLVE_TIMEOUT_MS
        );
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}
type CraftBottomActionsProps = {
  /** 是否展示底部操作区。 */
  visible: boolean;
  /** 点击预览。 */
  onPreview: () => void;
  /** 点击发起订单。 */
  onSubmit: () => void;
  /** 是否提交中。 */
  submitting?: boolean;
  /** 是否正在打开预览。 */
  previewing?: boolean;
  /** 底部动态安全距离。 */
  bottomPadding: number;
  /** 避开首页底部主 tabbar 的吸底偏移。 */
  bottomOffset: number;
  /** 设计稿缩放函数。 */
  scaleSize: (value: number) => number;
  /** 当前设计是否具备 360 预览所需的背景内容。 */
  hasPreviewBackground: boolean;
};

/**
 * 首页一级页签。
 * `my-designs` 对应固定“我的设计”tab，`craft` 对应具体某个设计壳工作区。
 */
type HomePrimaryTabKey = 'my-designs' | 'craft';
type MyDesignPendingAction = { type: 'delete'; designId: string };

/**
 * 读取单个路由参数，兼容字符串数组。
 */
function getSingleParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

/**
 * 当前选中态的小勾选徽标。
 */
function CheckBadge({
  scaleSize,
  dark = false,
}: {
  scaleSize: (value: number) => number;
  dark?: boolean;
}) {
  return (
    <Svg width={scaleSize(16)} height={scaleSize(16)} viewBox="0 0 16 16" fill="none">
      <Circle
        cx="8"
        cy="8"
        r="7"
        fill={dark ? '#222222' : '#A8A8A8'}
        stroke={dark ? '#222222' : '#A8A8A8'}
        strokeWidth="1"
      />
      <Path
        d="M5.2 8.2L7.1 10L10.8 6.2"
        stroke="#FFFFFF"
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 工艺卡片中统一的手机壳预览图。
 */
function StepPreview({
  scaleSize,
  source,
  resizeMode = 'cover',
}: {
  scaleSize: (value: number) => number;
  source?: ImageSourcePropType;
  resizeMode?: ImageResizeMode;
}) {
  const width = scaleSize(46);
  const height = scaleSize(94);
  const radius = scaleSize(8);

  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius,
        overflow: 'hidden',
        backgroundColor: '#F2F2F4',
      }}>
      {source ? (
        <Image
          fadeDuration={0}
          source={source}
          style={{
            width: '100%',
            height: '100%',
          }}
          resizeMode={resizeMode}
        />
      ) : null}
    </View>
  );
}

/**
 * 根据草稿列表生成顶部 tab 标题，重复机型会自动追加序号，避免标签重名。
 */
function buildDraftTabLabels(items: DiyDraftIndexItem[]) {
  const baseCounter = new Map<string, number>();
  const totalCounter = new Map<string, number>();

  const buildBaseLabel = (modelName: string) => {
    const compact = modelName
      .trim()
      .toLowerCase()
      .replace(/^iphone\s*/i, '')
      .replace(/^galaxy\s*/i, '')
      .replace(/\s+/g, '')
      .replace(/promax/g, 'pro')
      .replace(/plus/g, '+');

    return compact || modelName.trim().toLowerCase();
  };

  items.forEach((item) => {
    const baseLabel = buildBaseLabel(item.modelName);
    totalCounter.set(baseLabel, (totalCounter.get(baseLabel) ?? 0) + 1);
  });

  return items.map((item) => {
    const baseLabel = buildBaseLabel(item.modelName);
    const currentCount = (baseCounter.get(baseLabel) ?? 0) + 1;
    const totalCount = totalCounter.get(baseLabel) ?? 1;
    baseCounter.set(baseLabel, currentCount);

    return {
      ...item,
      label: totalCount > 1 ? `${baseLabel}-${currentCount}` : baseLabel,
      fullLabel: item.modelName,
    };
  });
}

function mergeDraftTabDetails(
  items: DiyDraftIndexItem[],
  details: Record<string, { brandName?: string; brandLogoUri?: string }>
) {
  return items.map((item) => ({
    ...item,
    brandName: details[item.draftId]?.brandName ?? item.brandName,
    brandLogoUri: details[item.draftId]?.brandLogoUri ?? item.brandLogoUri,
  }));
}

function resolveBrandLogoFromCatalog(brandName: string | undefined, catalogBrands: CatalogBrand[]) {
  const normalizedBrandName = brandName?.trim().toLowerCase();

  if (!normalizedBrandName) {
    return undefined;
  }

  return catalogBrands.find((brand) => brand.label.trim().toLowerCase() === normalizedBrandName)?.logoUri;
}

/**
 * 手机工艺页的步骤卡片。
 */
function StepCard({
  index,
  title,
  subtitle,
  value,
  active = false,
  showPreview = false,
  previewSource,
  previewContent,
  previewResizeMode = 'cover',
  selectedDescription,
  secondaryValue,
  onPress,
  onPressPreview,
  scaleSize,
}: StepCardProps) {
  const titleColor = active ? '#2A2A2A' : '#8E8E8E';
  const detailText = value ?? selectedDescription ?? subtitle;
  const shouldShowPreview = showPreview && Boolean(previewSource);
  const hasCompletedValue = Boolean(value);

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '100%',
        height: scaleSize(STEP_CARD_HEIGHT),
        position: 'relative',
        alignItems: 'center',
        paddingLeft: scaleSize(18),
        paddingRight: scaleSize(96),
        paddingTop: scaleSize(16),
        paddingBottom: scaleSize(16),
      }}>
      <View style={{ width: '100%', flex: 1, minWidth: 0, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            style={{
              color: titleColor,
              fontSize: scaleSize(24),
              fontStyle: 'italic',
              fontWeight: '600',
            }}>
            {index}
          </Text>
          <Text
            style={{
              marginLeft: scaleSize(8),
              color: titleColor,
              fontSize: scaleSize(16),
              fontWeight: '600',
            }}>
              {title}
          </Text>
        </View>

        <View style={{ marginTop: scaleSize(8) }}>
          <Text
            numberOfLines={2}
            style={{
              color: hasCompletedValue ? '#3A3A3A' : '#8E8E8E',
              fontSize: scaleSize(12),
              fontWeight: hasCompletedValue ? '500' : '400',
            }}>
            {detailText}
          </Text>

          {secondaryValue ? (
            <Text
              numberOfLines={1}
              style={{
                marginTop: scaleSize(4),
                color: '#3A3A3A',
                fontSize: scaleSize(12),
              }}>
              {secondaryValue}
            </Text>
          ) : null}
        </View>
      </View>

      <View
        style={{
          position: 'absolute',
          right: scaleSize(52),
          top: scaleSize(STEP_PREVIEW_VERTICAL_INSET),
        }}>
        {previewContent ?? (onPressPreview && shouldShowPreview ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation();
              onPressPreview();
            }}>
            <StepPreview scaleSize={scaleSize} source={previewSource} resizeMode={previewResizeMode} />
          </Pressable>
        ) : (
          <StepPreview
            scaleSize={scaleSize}
            source={shouldShowPreview ? previewSource : undefined}
            resizeMode={previewResizeMode}
          />
        ))}
      </View>

      <View
        style={{
          position: 'absolute',
          right: scaleSize(48),
          top: scaleSize(STEP_PREVIEW_VERTICAL_INSET - 1),
        }}>
        <CheckBadge scaleSize={scaleSize} dark={active} />
      </View>

      <View
        style={{
          position: 'absolute',
          right: scaleSize(18),
          top: 0,
          bottom: 0,
          justifyContent: 'center',
        }}>
        <Image
          source={HOME_STEP_CHEVRON_IMAGE}
          resizeMode="contain"
          style={{
            width: scaleSize(16),
            height: scaleSize(16),
          }}
        />
      </View>
    </Pressable>
  );
}

function buildCompactLabel(modelName: string) {
  return (
    modelName
      .trim()
      .toLowerCase()
      .replace(/^iphone\s*/i, '')
      .replace(/^galaxy\s*/i, '')
      .replace(/\s+/g, '')
      .replace(/promax/g, 'pro')
      .replace(/plus/g, '+') || modelName
  );
}

/**
 * 工艺页三步完成后的底部操作区。
 */
function CraftBottomActions({
  visible,
  onPreview,
  onSubmit,
  submitting = false,
  previewing = false,
  bottomPadding,
  bottomOffset,
  scaleSize,
  hasPreviewBackground,
}: CraftBottomActionsProps) {
  if (!visible) {
    return null;
  }

  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: bottomOffset,
        zIndex: 40,
        backgroundColor: '#FFFFFF',
        paddingTop: scaleSize(8),
        paddingBottom: bottomPadding,
      }}>
      <View
        style={{
          width: scaleSize(343),
          alignSelf: 'center',
          alignItems: 'stretch',
        }}>
        <Pressable
          accessible
          accessibilityRole="button"
          accessibilityLabel="360°View"
          accessibilityState={{ disabled: previewing || !hasPreviewBackground }}
          onPress={onPreview}
          disabled={previewing || !hasPreviewBackground}
          style={{
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: scaleSize(19),
            opacity: previewing || !hasPreviewBackground ? 0.45 : 1,
          }}>
          {previewing ? (
            <ActivityIndicator size="small" color="#15171E" />
          ) : (
            <Image
              source={HOME_360_VIEW_IMAGE}
              resizeMode="contain"
              style={{ width: scaleSize(85), height: scaleSize(24) }}
            />
          )}
        </Pressable>

        <Pressable
          onPress={onSubmit}
          style={{
            width: scaleSize(343),
            height: scaleSize(50),
            borderRadius: 999,
            backgroundColor: '#15171E',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: scaleSize(15),
              fontWeight: '600',
              textDecorationLine: 'none',
            }}>
            {submitting ? '提交中...' : '提交制作'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * 手机工艺页主体内容。
 * 这是机型选择后的中间页，负责承接效果、材质、图片三个入口。
 */
export function SelectCraftScreen() {
  const version = useSyncExternalStore(subscribeToDiyDraftSession, getDiyDraftSessionVersion);
  return isDiyDraftSessionReady() ? <SelectCraftContent key={version} /> : <View style={{ flex: 1, backgroundColor: '#fff' }} />;
}

function SelectCraftContent() {
  const router = useRouter();
  const navigation = useNavigation();
  const currentDeviceModel = useCurrentDeviceModel();
  const { scaleSize } = useDesignScale();
  const craftActionBottomPadding = useBottomSafeSpacing({ minimum: scaleSize(12) });
  const tabBarBottomInset = useBottomSafeSpacing({ minimum: scaleSize(30) });
  const craftActionBottomOffset =
    scaleSize(HOME_TAB_BAR_FLOATING_HEIGHT + HOME_TAB_BAR_TOP_PADDING + CRAFT_ACTION_TAB_BAR_GAP) +
    tabBarBottomInset;
  const requireLogin = useRequireLogin();
  const params = useLocalSearchParams<{
    model?: string | string[];
    brand?: string | string[];
    draftId?: string | string[];
    tab?: string | string[];
    preserveSubmittedDraft?: string | string[];
    submitOnReady?: string | string[];
  }>();
  const routeBrand = getSingleParam(params.brand)?.trim() || undefined;
  const preserveSubmittedDraft = getSingleParam(params.preserveSubmittedDraft) === '1';
  const [selectedEffectKey, setSelectedEffectKey] = useState<string | null>(null);
  const [selectedEffectLabel, setSelectedEffectLabel] = useState<string | null>(null);
  const [selectedMaterialKey, setSelectedMaterialKey] = useState<string | null>(null);
  const [selectedMaterialLabel, setSelectedMaterialLabel] = useState<string | null>(null);
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(
    getSingleParam(params.draftId) ?? null
  );
  const [activeHomePrimaryTab, setActiveHomePrimaryTab] = useState<HomePrimaryTabKey>(
    getSingleParam(params.tab) === 'my-designs' ? 'my-designs' : 'craft'
  );
  const [currentModel, setCurrentModel] = useState(
    getSingleParam(params.model)?.trim() || '选择手机型号'
  );
  const [canvasDraft, setCanvasDraft] = useState<DiyDraft | null>(null);
  const [diySummary, setDiySummary] = useState<DiyDraftSummary | null>(null);
  const [previewModelAssets, setPreviewModelAssets] = useState<{
    caseBackImageUri?: string;
    caseBaseImageUri?: string;
    caseMaterialImageUri?: string;
    caseMaskImageUri?: string;
    caseModelGlbUri?: string;
    craftMode?: 'single' | 'dual';
  }>({});

  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [materialOptions, setMaterialOptions] = useState<CatalogMaterial[]>([]);
  const [draftTabs, setDraftTabs] = useState<DiyDraftIndexItem[]>([]);
  const [draftTabDetails, setDraftTabDetails] = useState<Record<string, { brandName?: string; brandLogoUri?: string }>>({});
  const [myDesignItems, setMyDesignItems] = useState<MyDesignCardItem[]>([]);
  const [myDesignLoadError, setMyDesignLoadError] = useState(false);
  const [myDesignRefreshing, setMyDesignRefreshing] = useState(false);
  const [hasResolvedMyDesigns, setHasResolvedMyDesigns] = useState(false);
  const [hasResolvedDraftOnce, setHasResolvedDraftOnce] = useState(false);
  const [draftDeleteConfirmVisible, setDraftDeleteConfirmVisible] = useState(false);
  const [submittingDraftId, setSubmittingDraftId] = useState<string | null>(null);
  const submitting = Boolean(submittingDraftId);
  const [previewing, setPreviewing] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [unsupportedCurrentModel, setUnsupportedCurrentModel] = useState<string | null>(null);
  const [transitioningMessage, setTransitioningMessage] = useState<string | null>(null);
  const [myDesignPendingAction, setMyDesignPendingAction] = useState<MyDesignPendingAction | null>(
    null
  );
  const previewOpeningRef = useRef(false);
  const homeSubmitInFlightRef = useRef(false);
  const hasResolvedDraftOnceRef = useRef(false);
  const hydrateDraftPromiseRef = useRef<Promise<void> | null>(null);
  const draftHydrationVersionRef = useRef(0);
  const currentDraftIdRef = useRef(currentDraftId);
  currentDraftIdRef.current = currentDraftId;
  /**
   * 顶部 tab 切换时记录最新一次目标 draftId，用于在异步加载回调里
   * 丢弃过期结果，避免快速连续点击多个 tab 时旧加载结果覆盖新状态。
   */
  const pendingDraftLoadRef = useRef<string | null>(null);
  const myDesignRequestVersionRef = useRef(0);
  const draftHeaderTabs = useMemo(
    () => buildDraftTabLabels(mergeDraftTabDetails(draftTabs, draftTabDetails)),
    [draftTabDetails, draftTabs]
  );
  const headerTabs = useMemo(
    () => {
      const tabs = draftHeaderTabs.map((item) => ({
        ...item,
        type: 'draft' as const,
      }));

      const draftItems = tabs.filter((item) => item.draftId !== MY_DESIGNS_TAB_ID);

      if (myDesignItems.length === 0 && !myDesignLoadError &&
        getSingleParam(params.tab) !== 'my-designs') {
        return draftItems;
      }

      return [
        {
          draftId: MY_DESIGNS_TAB_ID,
          label: '我的设计',
          fullLabel: '我的设计',
          type: 'my-designs' as const,
        },
        ...draftItems,
      ];
    },
    [draftHeaderTabs, myDesignItems.length, myDesignLoadError, params.tab]
  );

  const selectedEffectPreviewSource = useMemo(() => {
    const selectedEffect = effectOptions.find((item) => {
      return (
        item.key === selectedEffectKey ||
        item.id === selectedEffectKey ||
        item.id === selectedEffectLabel ||
        item.label === selectedEffectLabel
      );
    });
    const previewUri = selectedEffect?.imageUri ?? selectedEffect?.previewImageUris[0];

    return previewUri ? { uri: previewUri } : undefined;
  }, [effectOptions, selectedEffectKey, selectedEffectLabel]);

  const selectedMaterial = useMemo(
    () =>
      materialOptions.find((item) => {
        return (
          item.key === selectedMaterialKey ||
          item.id === selectedMaterialKey ||
          item.id === selectedMaterialLabel ||
          item.label === selectedMaterialLabel
        );
      }),
    [materialOptions, selectedMaterialKey, selectedMaterialLabel]
  );

  const selectedMaterialPreviewSource = useMemo(() => {
    const previewUri =
      previewModelAssets.caseMaterialImageUri ??
      selectedMaterial?.imageUri ??
      selectedMaterial?.previewImageUris[0] ??
      previewModelAssets.caseBackImageUri ??
      previewModelAssets.caseBaseImageUri;

    return previewUri ? { uri: previewUri } : undefined;
  }, [previewModelAssets, selectedMaterial]);

  const hydrateCatalogOptions = useCallback(async () => {
    try {
      const [nextEffects, nextMaterials] = await Promise.all([
        listCatalogEffects(),
        listCatalogMaterials(),
      ]);

      setEffectOptions(nextEffects);
      setMaterialOptions(nextMaterials);
    } catch {
      setEffectOptions([]);
      setMaterialOptions([]);
    }
  }, []);

  /**
   * 同步本地创作工作区。订单已支付的草稿不再作为可编辑工作区展示；
   * “我的设计”只由远端 appUserDesign 接口提供。
   */
  const hydrateDraftTabs = useCallback(async () => {
    const [indexItems, cachedOrders] = await Promise.all([
      readDiyDraftIndex(),
      loadCachedOrderRecords().catch(() => []),
    ]);
    const paidDraftIds = new Set(
      cachedOrders
        .filter((order) => (
          order.status === 'pending-shipment' ||
          order.status === 'pending-receive' ||
          order.status === 'completed'
        ))
        .map((order) => order.product.draftId)
        .filter((draftId): draftId is string => Boolean(draftId))
    );
    const routeDraftId = getSingleParam(params.draftId);
    const pendingDraftItems = indexItems.filter((item) => (
      !paidDraftIds.has(item.draftId) ||
      (preserveSubmittedDraft && item.draftId === routeDraftId)
    ));

    // 仅在确实需要回填 logo 时才请求品牌目录，避免每次切换工作区都触发一次。
    const needsBrandLogoFallback =
      pendingDraftItems.some((item) => !item.brandLogoUri);
    const catalogBrandsPromise: Promise<CatalogBrand[]> = needsBrandLogoFallback
      ? listCatalogBrands().catch(() => [] as CatalogBrand[])
      : Promise.resolve([]);

    const catalogBrands = await catalogBrandsPromise;

    const pendingDraftDetails: Record<string, { brandName?: string; brandLogoUri?: string }> = {};

    for (const item of pendingDraftItems) {
      pendingDraftDetails[item.draftId] = {
        brandName: item.brandName,
        brandLogoUri:
          item.brandLogoUri ?? resolveBrandLogoFromCatalog(item.brandName, catalogBrands),
      };
    }

    setDraftTabDetails(pendingDraftDetails);

    return {
      pendingDraftItems,
    };
  }, [params.draftId, preserveSubmittedDraft]);

  const hydrateMyDesigns = useCallback(async () => {
    const requestVersion = myDesignRequestVersionRef.current + 1;
    myDesignRequestVersionRef.current = requestVersion;

    if (!getAccessToken()) {
      if (requestVersion === myDesignRequestVersionRef.current) {
        setMyDesignItems([]);
        setMyDesignLoadError(false);
        setHasResolvedMyDesigns(true);
      }
      return;
    }

    try {
      const designs = await loadUserDesigns();
      if (requestVersion === myDesignRequestVersionRef.current) {
        setMyDesignItems(designs.map((design) => ({
          designId: design.id,
          brandName: design.brandName,
          modelName: design.modelName,
          compactLabel: buildCompactLabel(design.modelName),
          effectLabel: design.effectLabel,
          materialLabel: design.materialLabel,
          updatedAt: design.updatedAt,
          previewUri: design.showImg,
        })));
        setMyDesignLoadError(false);
      }
    } catch {
      if (requestVersion === myDesignRequestVersionRef.current) {
        setMyDesignLoadError(true);
      }
    } finally {
      if (requestVersion === myDesignRequestVersionRef.current) {
        setHasResolvedMyDesigns(true);
      }
    }
  }, []);

  const handleRefreshMyDesigns = useCallback(async () => {
    if (myDesignRefreshing) {
      return;
    }

    try {
      setMyDesignRefreshing(true);
      await hydrateMyDesigns();
    } finally {
      setMyDesignRefreshing(false);
    }
  }, [hydrateMyDesigns, myDesignRefreshing]);

  /**
   * 读取当前会话草稿。
   * 首页只负责恢复已有草稿，不再根据旧路由参数自动创建新草稿，
   * 避免删除最后一个设计后被残留参数重新拉起。
   */
  const hydrateDraft = useCallback(async () => {
    const hydrationVersion = draftHydrationVersionRef.current;
    const returnToMyDesigns = getSingleParam(params.tab) === 'my-designs';
    const routeDraftId = getSingleParam(params.draftId) ?? undefined;
    const routeModel = getSingleParam(params.model)?.trim() || undefined;
    const nextDraftTabsResult = await hydrateDraftTabs();
    if (hydrationVersion !== draftHydrationVersionRef.current) {
      return;
    }
    const eligibleDraftItems = nextDraftTabsResult.pendingDraftItems;
    setDraftTabs(eligibleDraftItems);

    const nextDraft = await resolveDiyDraftSession({
      activate: false,
      // 仅在路由显式指定草稿时走强指定恢复；从子页面返回时应优先跟随 activeDraftId，
      // 避免页面内遗留的旧 currentDraftId 把刚新建/切换完成的新草稿覆盖回去。
      draftId: routeDraftId,
      // 首页只允许恢复仍能展示为机型 tab 的草稿。已支付但继续保存在本地的草稿
      // 不能在冷启动时重新成为 currentDraftId，否则内容区与顶部 tab 会失配。
      eligibleDraftIds: eligibleDraftItems.map((item) => item.draftId),
      modelName: routeModel,
      brandName: routeBrand,
      createIfMissing: false,
    });
    if (hydrationVersion !== draftHydrationVersionRef.current) {
      return;
    }

    if (!nextDraft) {
      if (!returnToMyDesigns && (routeDraftId || routeModel || routeBrand)) {
        router.replace('/home');
      }

      setCurrentDraftId(null);
      setCurrentModel('选择手机型号');
      setSelectedEffectKey(null);
      setSelectedEffectLabel(null);
      setSelectedMaterialKey(null);
      setSelectedMaterialLabel(null);
      setDiySummary(null);
      setCanvasDraft(null);
      setPreviewModelAssets({});
      setActiveHomePrimaryTab(returnToMyDesigns ? 'my-designs' : 'craft');
      if (returnToMyDesigns) {
        router.setParams({
          tab: 'my-designs',
          draftId: undefined,
          model: undefined,
          brand: undefined,
          preserveSubmittedDraft: undefined,
        });
      }
      hasResolvedDraftOnceRef.current = true;
      setHasResolvedDraftOnce(true);
      return;
    }

    // 解析时不写激活 ID；通过版本检查后才排队写入，避免已取消的旧恢复覆盖用户切换。
    await setActiveDiyDraftId(nextDraft.draftId);
    if (hydrationVersion !== draftHydrationVersionRef.current) return;

    setCurrentDraftId(nextDraft.draftId);
    setCurrentModel(nextDraft.product.modelName);
    setSelectedEffectKey(nextDraft.product.effectKey ?? null);
    setSelectedEffectLabel(nextDraft.product.effectLabel ?? null);
    setSelectedMaterialKey(nextDraft.product.materialKey ?? null);
    setSelectedMaterialLabel(nextDraft.product.materialLabel ?? null);
    setDiySummary(nextDraft.summary);
    setCanvasDraft(nextDraft);
    setPreviewModelAssets({
      caseBackImageUri: nextDraft.product.caseBackImageUri,
      caseBaseImageUri: nextDraft.product.caseBaseImageUri,
      caseMaterialImageUri: nextDraft.product.caseMaterialImageUri,
      caseMaskImageUri: nextDraft.product.caseMaskImageUri,
      caseModelGlbUri: nextDraft.product.caseModelGlbUri,
      craftMode: nextDraft.product.craftMode,
    });

    // 首页实例从“我的设计”返回时，若激活草稿已被新增/切换，必须同步切回对应机型草稿 Tab。
    // 仅首次 hydrate 才切换会导致内容已经是新草稿，但顶部仍保留“我的设计”选中态。
    if (returnToMyDesigns) {
      // 恢复草稿只更新工作区数据，不能覆盖详情页明确要求返回的列表页签。
      setActiveHomePrimaryTab('my-designs');
      router.setParams({
        tab: 'my-designs',
        draftId: undefined,
        model: undefined,
        brand: undefined,
        preserveSubmittedDraft: undefined,
      });
    } else if (
      !hasResolvedDraftOnceRef.current ||
      nextDraft.draftId !== currentDraftIdRef.current ||
      routeDraftId
    ) {
      setActiveHomePrimaryTab('craft');
    }
    hasResolvedDraftOnceRef.current = true;
    setHasResolvedDraftOnce(true);
    // 路由只表达本次进入首页的恢复意图。消费后跟随 activeDraftId，
    // 否则切换到 B 再从编辑器返回，残留的 A 参数会把工作区切回 A。
    // 提交回跳和保留已提交草稿仍由各自流程持有参数。
    if (!preserveSubmittedDraft && getSingleParam(params.submitOnReady) !== '1' &&
      (routeDraftId || routeModel || routeBrand)) {
      router.setParams({ draftId: undefined, model: undefined, brand: undefined });
    }
  }, [
    hydrateDraftTabs,
    params.draftId,
    params.model,
    params.submitOnReady,
    params.tab,
    preserveSubmittedDraft,
    router,
    routeBrand,
  ]);

  const handleHydrateDraftError = useCallback(() => {
    setCurrentDraftId(null);
    setCurrentModel('选择手机型号');
    setSelectedEffectKey(null);
    setSelectedEffectLabel(null);
    setSelectedMaterialKey(null);
    setSelectedMaterialLabel(null);
    setDiySummary(null);
    setCanvasDraft(null);
    setPreviewModelAssets({});
    setActiveHomePrimaryTab('craft');
    setCreatingDraft(false);
    setTransitioningMessage(null);
    hasResolvedDraftOnceRef.current = true;
    setHasResolvedDraftOnce(true);
  }, []);

  const handleHomeDraftCreated = useCallback((nextDraft: DiyDraft) => {
    router.setParams({ tab: undefined });
    setCurrentDraftId(nextDraft.draftId);
    setCurrentModel(nextDraft.product.modelName);
    setSelectedEffectKey(nextDraft.product.effectKey ?? null);
    setSelectedEffectLabel(nextDraft.product.effectLabel ?? null);
    setSelectedMaterialKey(nextDraft.product.materialKey ?? null);
    setSelectedMaterialLabel(nextDraft.product.materialLabel ?? null);
    setDiySummary(nextDraft.summary);
    setCanvasDraft(nextDraft);
    setPreviewModelAssets({
      caseBackImageUri: nextDraft.product.caseBackImageUri,
      caseBaseImageUri: nextDraft.product.caseBaseImageUri,
      caseMaterialImageUri: nextDraft.product.caseMaterialImageUri,
      caseMaskImageUri: nextDraft.product.caseMaskImageUri,
      caseModelGlbUri: nextDraft.product.caseModelGlbUri,
      craftMode: nextDraft.product.craftMode,
    });
    setActiveHomePrimaryTab('craft');
    hasResolvedDraftOnceRef.current = true;
    setHasResolvedDraftOnce(true);
    setDraftTabs((currentItems) => [
      {
        draftId: nextDraft.draftId,
        brandName: nextDraft.product.brandName,
        brandLogoUri: nextDraft.product.brandLogoUri,
        modelName: nextDraft.product.modelName,
        updatedAt: nextDraft.updatedAt,
        status: nextDraft.status,
        hasEditorContent: nextDraft.summary.hasEditorContent,
        coverPreviewUri: nextDraft.summary.coverPreviewUri,
      },
      ...currentItems.filter((item) => item.draftId !== nextDraft.draftId),
    ]);
    setDraftTabDetails((currentDetails) => ({
      ...currentDetails,
      [nextDraft.draftId]: {
        brandName: nextDraft.product.brandName,
        brandLogoUri: nextDraft.product.brandLogoUri,
      },
    }));
  }, [router]);

  const runHydrateDraft = useCallback(() => {
    if (hydrateDraftPromiseRef.current) {
      return hydrateDraftPromiseRef.current;
    }

    const version = draftHydrationVersionRef.current;
    const hydratePromise = hydrateDraft()
      .catch(() => {
        if (version === draftHydrationVersionRef.current) handleHydrateDraftError();
      })
      .finally(() => {
        if (hydrateDraftPromiseRef.current === hydratePromise) {
          hydrateDraftPromiseRef.current = null;
        }
      });
    hydrateDraftPromiseRef.current = hydratePromise;
    return hydratePromise;
  }, [handleHydrateDraftError, hydrateDraft]);

  useEffect(() => {
    void hydrateCatalogOptions();
  }, [hydrateCatalogOptions]);

  useFocusEffect(
    useCallback(() => {
      previewOpeningRef.current = false;
      setPreviewing(false);
      void runHydrateDraft();
      void hydrateCatalogOptions();

      void hydrateMyDesigns();

      return () => {
        // 返回后必须重新读取编辑器保存的草稿，失焦前的请求不再拥有首页状态。
        draftHydrationVersionRef.current += 1;
        hydrateDraftPromiseRef.current = null;
        pendingDraftLoadRef.current = null;
      };
    }, [hydrateCatalogOptions, hydrateMyDesigns, runHydrateDraft])
  );

  useFocusEffect(useCallback(() => {
    if (canvasDraft?.draftId === currentDraftId) return warmDiyDraftPreview(canvasDraft);
  }, [canvasDraft, currentDraftId]));

  const selectedEffectTitle =
    selectedEffectLabel || getOptionTitleByKey(EFFECT_OPTIONS, selectedEffectKey);
  const selectedMaterialTitle =
    selectedMaterialLabel || getOptionTitleByKey(MATERIAL_OPTIONS, selectedMaterialKey);
  const materialValue = selectedMaterialTitle || undefined;
  const hasCompletedEffectStep = Boolean(selectedEffectKey || selectedEffectLabel || diySummary?.hasEffectSelection);
  const hasCompletedMaterialStep = Boolean(
    selectedMaterialKey || selectedMaterialLabel || diySummary?.hasMaterialSelection
  );
  const hasCompletedEditorStep = Boolean(diySummary?.hasEditorContent);
  const hasPreviewBackground = Boolean(
    diySummary &&
      hasDiyPreviewContent(previewModelAssets.craftMode, diySummary)
  );
  const hasCompletedCraftSteps = hasCompletedEffectStep && hasCompletedMaterialStep && hasCompletedEditorStep;
  const currentDraftIsVisible = Boolean(
    currentDraftId && draftTabs.some((item) => item.draftId === currentDraftId)
  );
  useEffect(() => {
    if (!hasResolvedDraftOnce || !hasResolvedMyDesigns) {
      return;
    }

    if (
      activeHomePrimaryTab === 'my-designs' &&
      getSingleParam(params.tab) !== 'my-designs' &&
      myDesignItems.length === 0 &&
      !myDesignLoadError
    ) {
      setActiveHomePrimaryTab('craft');
      return;
    }

    // No local draft means the remote design list is the only valid workspace.
    // This also restores the order-success return target once the API completes.
    if (
      !currentDraftIsVisible &&
      draftTabs.length === 0 &&
      (myDesignItems.length > 0 || myDesignLoadError)
    ) {
      setActiveHomePrimaryTab('my-designs');
    }
  }, [
    activeHomePrimaryTab,
    params.tab,
    currentDraftIsVisible,
    draftTabs.length,
    hasResolvedDraftOnce,
    hasResolvedMyDesigns,
    myDesignItems.length,
    myDesignLoadError,
  ]);
  const showHomeOverlay =
    getSingleParam(params.tab) !== 'my-designs' &&
    hasResolvedDraftOnce &&
    hasResolvedMyDesigns &&
    !currentDraftIsVisible &&
    draftTabs.length === 0 &&
    myDesignItems.length === 0 &&
    !myDesignLoadError;
  const myDesignActionSheetConfig = useMemo(() => {
    if (myDesignPendingAction?.type === 'delete') {
      return {
        title: '删除设计',
        description: '删除后该设计将无法恢复，是否继续？',
        confirmLabel: '确认删除',
      };
    }

    return null;
  }, [myDesignPendingAction]);

  /**
   * 展示工艺页里的弱提醒提示。
   */
  const showToast = useCallback((message: string) => {
    if (!showHomeOverlay) {
      showGlobalToast(message);
    }
  }, [showHomeOverlay]);

  const handleOpenMaterialSelection = useCallback(() => {
    if (!hasCompletedEffectStep) {
      showToast('请先选择呈现效果');
      return;
    }

    router.push('/select-material');
  }, [hasCompletedEffectStep, router, showToast]);

  /**
   * 点击顶部 tab 时切换当前激活草稿。
   *
   * 性能要点：
   * - 先同步切高亮态（setCurrentDraftId / setActiveHomePrimaryTab），
   *   按下瞬间 tab 高亮立即响应，避免“卡顿感”。
   * - AsyncStorage 写入用 fire-and-forget，不阻塞 UI。
   * - loadDiyDraft 异步加载草稿明细；通过 pendingDraftLoadRef 做竞态
   *   保护——若用户在加载完成前再次切换到其它 tab，丢弃过期结果。
   */
  const handleSelectDraftTab = useCallback(
    async (draftId: string) => {
      if (!draftId) {
        return;
      }

      if (draftId === MY_DESIGNS_TAB_ID) {
        router.setParams({ tab: 'my-designs', draftId: undefined, model: undefined,
          brand: undefined, preserveSubmittedDraft: undefined, submitOnReady: undefined });
        setActiveHomePrimaryTab('my-designs');
        return;
      }

      router.setParams({ tab: undefined });
      if (draftId === currentDraftId) {
        setActiveHomePrimaryTab('craft');
        return;
      }

      draftHydrationVersionRef.current += 1;
      pendingDraftLoadRef.current = draftId;
      setCurrentDraftId(draftId);
      setActiveHomePrimaryTab('craft');
      void setActiveDiyDraftId(draftId);

      const nextDraft = await loadDiyDraft(draftId);

      if (pendingDraftLoadRef.current !== draftId) {
        return;
      }

      if (nextDraft) {
        setCurrentModel(nextDraft.product.modelName);
        setSelectedEffectKey(nextDraft.product.effectKey ?? null);
        setSelectedEffectLabel(nextDraft.product.effectLabel ?? null);
        setSelectedMaterialKey(nextDraft.product.materialKey ?? null);
        setSelectedMaterialLabel(nextDraft.product.materialLabel ?? null);
        setDiySummary(nextDraft.summary);
        setCanvasDraft(nextDraft);
        setPreviewModelAssets({
          caseBackImageUri: nextDraft.product.caseBackImageUri,
          caseBaseImageUri: nextDraft.product.caseBaseImageUri,
          caseMaterialImageUri: nextDraft.product.caseMaterialImageUri,
          caseMaskImageUri: nextDraft.product.caseMaskImageUri,
          caseModelGlbUri: nextDraft.product.caseModelGlbUri,
          craftMode: nextDraft.product.craftMode,
        });
      }
    },
    [currentDraftId, router]
  );

  /**
   * 基于当前设备快速新增一个空白设计草稿，并切换到新工作区。
   * 仅在设备识别到受支持机型时创建，避免把当前工作区的其他机型复制成当前手机。
   */
  const handleAddCurrentModelDesign = useCallback(async () => {
    try {
      setCreatingDraft(true);
      const supportedDeviceResult = await resolveSupportedDeviceWithTimeout(currentDeviceModel);
      // 检测期间可能已进入登录等页面，晚到结果不能再弹出首页提示。
      if (!navigation.isFocused()) return;

      if (supportedDeviceResult.status === 'supported') {
        const nextDraft = await createDraftFromSupportedDevice(
          supportedDeviceResult.matched.brand,
          supportedDeviceResult.matched.model
        );

        await setActiveDiyDraftId(nextDraft.draftId);
        handleHomeDraftCreated(nextDraft);
        void hydrateDraftTabs().then((result) => {
          setDraftTabs(result.pendingDraftItems);
        }).catch(() => undefined);
        return;
      }

      if (supportedDeviceResult.status === 'unsupported') {
        setUnsupportedCurrentModel(
          formatDeviceIdentityDisplayName(
            supportedDeviceResult.deviceModel ?? currentDeviceModel,
            supportedDeviceResult.deviceBrand
          ) ?? '未识别机型'
        );
        requestSheet(HOME_SHEET_ID.UNSUPPORTED);
      } else {
        requestSheet(HOME_SHEET_ID.NOT_DETECTED);
      }
    } catch {
      showToast('添加失败，请稍后重试');
    } finally {
      setCreatingDraft(false);
    }
  }, [currentDeviceModel, handleHomeDraftCreated, hydrateDraftTabs, navigation, showToast]);

  /**
   * 预览当前最新成图。
   */
  const handlePreviewDesign = useCallback(async () => {
    if (previewOpeningRef.current) {
      return;
    }

    const latestDraft = currentDraftId ? await loadDiyDraft(currentDraftId) : null;
    const nextSummary = latestDraft?.summary ?? diySummary;
    const nextPreviewAssets = latestDraft
      ? {
          caseBackImageUri: latestDraft.product.caseBackImageUri,
          caseBaseImageUri: latestDraft.product.caseBaseImageUri,
          caseMaterialImageUri: latestDraft.product.caseMaterialImageUri,
          caseMaskImageUri: latestDraft.product.caseMaskImageUri,
          caseModelGlbUri: latestDraft.product.caseModelGlbUri,
          craftMode: latestDraft.product.craftMode,
        }
      : previewModelAssets;
    const nextDesignPreviewUri = nextSummary?.renderedPreviewUri ?? nextSummary?.coverPreviewUri;

    if (
      !nextSummary ||
      !hasDiyPreviewContent(nextPreviewAssets.craftMode, nextSummary)
    ) {
      showToast('请先添加设计图');
      return;
    }

    if (!nextDesignPreviewUri) {
      showToast('暂无可预览内容，请先完成图案设计');
      return;
    }

    if (latestDraft) {
      setDiySummary(nextSummary);
      setCanvasDraft(latestDraft);
      setPreviewModelAssets(nextPreviewAssets);
      setCurrentModel(latestDraft.product.modelName);
      setSelectedEffectKey(latestDraft.product.effectKey ?? null);
      setSelectedEffectLabel(latestDraft.product.effectLabel ?? null);
      setSelectedMaterialKey(latestDraft.product.materialKey ?? null);
      setSelectedMaterialLabel(latestDraft.product.materialLabel ?? null);
    }

    previewOpeningRef.current = true;
    setPreviewing(true);

    try {
      const previewTextures = buildDiyPreviewTextures({
        craftMode: nextPreviewAssets.craftMode,
        previewBackgroundTextureUri: nextSummary?.previewBackgroundTextureUri,
        previewForegroundTextureUri: nextSummary?.previewForegroundTextureUri,
        printImg1Uri: nextSummary?.printImg1Uri,
        printImg2Uri: nextSummary?.printImg2Uri,
        hasForegroundContent: nextSummary?.hasForegroundContent,
      });
      const sessionId = createPreviewSession({
        source: 'craft',
        title: '预览',
        imageUri: nextDesignPreviewUri,
        modelUrl: nextPreviewAssets.caseModelGlbUri,
        modelName: latestDraft?.product.modelName ?? currentModel,
        brandName: latestDraft?.product.brandName ?? routeBrand ?? undefined,
        brandLogoUri: latestDraft?.product.brandLogoUri,
        effectLabel: latestDraft?.product.effectLabel ?? selectedEffectTitle ?? undefined,
        materialLabel:
          latestDraft?.product.materialLabel ??
          (latestDraft?.product.materialVariantLabel ? latestDraft.product.materialVariantLabel : materialValue) ??
          undefined,
        baseTextureUri: nextPreviewAssets.caseBackImageUri ?? nextPreviewAssets.caseBaseImageUri,
        caseMaterialTextureUri: nextPreviewAssets.caseMaterialImageUri,
        maskTextureUri: nextPreviewAssets.caseMaskImageUri,
        ringTextureUri:
          shouldShowDiyRingLayer(latestDraft)
            ? latestDraft?.product.caseRingImageUri
            : undefined,
        ...previewTextures,
        ...(nextPreviewAssets.craftMode !== 'dual' && shouldShowDiyRingLayer(latestDraft)
          ? { foregroundTextureUnderRing: true } : {}),
        allowZRotation: false,
      });

      router.push({
        pathname: '/design-preview',
        params: { sessionId },
      });
    } catch {
      previewOpeningRef.current = false;
      setPreviewing(false);
      showToast('预览打开失败，请稍后重试');
    }
  }, [
    currentDraftId,
    currentModel,
    diySummary,
    materialValue,
    previewModelAssets,
    routeBrand,
    router,
    selectedEffectTitle,
    showToast,
  ]);

  const handleCloseSubmit = useCallback(() => {
    homeSubmitInFlightRef.current = false;
    setSubmittingDraftId(null);
  }, []);
  const handleSubmitted = useCallback((draftId: string) => {
    homeSubmitInFlightRef.current = false;
    setSubmittingDraftId(null);
    router.push({ pathname: '/order-confirm', params: { draftId } });
  }, [router]);
  const handleOpenSubmitConfirm = useCallback(() => {
    if (submitting || homeSubmitInFlightRef.current || !currentDraftId) return;
    const returnTo = '/home?draftId=' + encodeURIComponent(currentDraftId) + '&submitOnReady=1';
    if (!requireLogin(returnTo)) return;
    homeSubmitInFlightRef.current = true;
    setSubmittingDraftId(currentDraftId);
  }, [currentDraftId, requireLogin, submitting]);

  // 登录后回首页继续本次提交，先消费参数，取消/失败后不自动重复。
  useFocusEffect(useCallback(() => {
    if (getSingleParam(params.submitOnReady) !== '1' || !getAccessToken() ||
      !hasResolvedDraftOnce || currentDraftId !== getSingleParam(params.draftId)) return;
    router.setParams({ submitOnReady: undefined });
    handleOpenSubmitConfirm();
  }, [currentDraftId, handleOpenSubmitConfirm, hasResolvedDraftOnce, params.draftId, params.submitOnReady, router]));

  /**
   * 删除当前工艺草稿，并自动切换到下一个可用草稿。
   */
  const resetDesignSelections = async () => {
    if (!currentDraftId) {
      return;
    }

    try {
      setTransitioningMessage('正在整理设计内容');
      await deleteDiyDraft(currentDraftId);
      const nextDraftTabsResult = await hydrateDraftTabs();
      const remainingDrafts = nextDraftTabsResult.pendingDraftItems;
      setDraftTabs(nextDraftTabsResult.pendingDraftItems);

      if (remainingDrafts[0]?.draftId) {
        // 删除当前草稿后，顶部 tab 会切到第一条；必须复用完整的 tab
        // 切换流程加载其内容，否则下方工作区仍显示已删除草稿的旧状态。
        await handleSelectDraftTab(remainingDrafts[0].draftId);
        return;
      }

      await clearActiveDiyDraftId();
      router.replace('/home');
      setCurrentDraftId(null);
      setCurrentModel('选择手机型号');
      setSelectedEffectKey(null);
      setSelectedEffectLabel(null);
      setSelectedMaterialKey(null);
      setSelectedMaterialLabel(null);
      setDiySummary(null);
      setCanvasDraft(null);
      setPreviewModelAssets({});
    } finally {
      setTransitioningMessage(null);
    }
  };

  /**
   * 处理“我的设计”页签内的删除操作。
   */
  const handleConfirmMyDesignAction = useCallback(async () => {
    if (!myDesignPendingAction) {
      return;
    }

    try {
      setTransitioningMessage('正在整理我的设计');
      await deleteUserDesignById(myDesignPendingAction.designId);
      await hydrateMyDesigns();
      showToast('已删除设计');
    } catch {
      showToast('删除失败，请稍后重试');
    } finally {
      setTransitioningMessage(null);
      setMyDesignPendingAction(null);
    }
  }, [hydrateMyDesigns, myDesignPendingAction, showToast]);

  return (
    <>
      <SelectionPageShell
        hidden={showHomeOverlay}
        model={currentModel}
        onAddOtherModel={() => {
          router.setParams({ tab: undefined });
          setActiveHomePrimaryTab('craft');
          router.push('/select-device-model');
        }}
        onAddCurrentModel={() => {
          void handleAddCurrentModelDesign();
        }}
        addDesignBusy={creatingDraft}
        onChangeModel={() =>
          router.push({
            pathname: '/select-device-model',
            params: currentDraftId
              ? {
                  mode: 'replace',
                  draftId: currentDraftId,
                }
              : {
                  mode: 'replace',
                },
          })
        }
        onDeleteDesign={resetDesignSelections}
        tabs={headerTabs}
        activeDraftId={
          activeHomePrimaryTab === 'my-designs'
            ? MY_DESIGNS_TAB_ID
            : currentDraftIsVisible
              ? currentDraftId
              : null
        }
        onSelectTab={handleSelectDraftTab}
        onDeleteTab={(draftId) => {
          if (draftId === currentDraftId) {
            setDraftDeleteConfirmVisible(true);
          }
        }}
        showMoreActions={false}
        showMyDesignsShortcut={myDesignItems.length > 0 || myDesignLoadError}>
        <View style={{ flex: 1, position: 'relative' }}>
          {activeHomePrimaryTab === 'my-designs' && !showHomeOverlay ? (
            <MyDesignsPanel
              items={myDesignItems}
              errorMessage={myDesignLoadError ? '我的设计加载失败，请检查网络后重试。' : null}
              refreshing={myDesignRefreshing}
              onRefresh={() => {
                void handleRefreshMyDesigns();
              }}
              onRetry={() => {
                void handleRefreshMyDesigns();
              }}
              onPressItem={(designId) => {
                // 先准备历史栈中的列表页，让按钮、系统返回和手势都能自然返回。
                router.setParams({ tab: 'my-designs', draftId: undefined, model: undefined,
                  brand: undefined, preserveSubmittedDraft: undefined, submitOnReady: undefined });
                router.push({
                  pathname: '/my-design-detail',
                  params: {
                    designId,
                  },
                });
              }}
              onLongPressItem={(designId) => {
                setMyDesignPendingAction({
                  type: 'delete',
                  designId,
                });
              }}
            />
          ) : currentDraftIsVisible && currentDraftId ? (
            <ScrollView
              bounces
              alwaysBounceVertical
              showsVerticalScrollIndicator={false}
              style={{
                flex: 1,
              }}
              contentContainerStyle={{
                paddingTop: scaleSize(SELECT_CRAFT_CONTENT_TOP_PADDING),
                paddingHorizontal: scaleSize(16),
                paddingBottom: hasCompletedCraftSteps
                  ? scaleSize(92) + craftActionBottomPadding + craftActionBottomOffset
                  : scaleSize(28),
              }}>
              <View
                style={{
                  width: '100%',
                  borderRadius: scaleSize(22),
                  backgroundColor: '#F7F7F8',
                  overflow: 'hidden',
                }}>
                <StepCard
                  index="1."
                  title="选择呈现效果"
                  subtitle="双层图立体高级/单层图简约大气"
                  value={selectedEffectTitle}
                  active={hasCompletedEffectStep}
                  showPreview
                  previewSource={selectedEffectPreviewSource}
                  previewResizeMode="contain"
                  selectedDescription="双层图立体高级/单层图简约大气"
                  onPress={() => router.push('/select-effect')}
                  scaleSize={scaleSize}
                />

                <View
                  style={{
                    height: 1,
                    marginHorizontal: scaleSize(24),
                    backgroundColor: '#DEDEDE',
                  }}
                />

                <StepCard
                  index="2."
                  title="选择规格"
                  subtitle="裸壳/磁环"
                  value={materialValue}
                  active={hasCompletedMaterialStep}
                  showPreview={hasCompletedMaterialStep}
                  previewSource={selectedMaterialPreviewSource}
                  previewResizeMode="cover"
                  selectedDescription="裸壳/磁环"
                  onPressPreview={handleOpenMaterialSelection}
                  onPress={handleOpenMaterialSelection}
                  scaleSize={scaleSize}
                />

                <View
                  style={{
                    height: 1,
                    marginHorizontal: scaleSize(24),
                    backgroundColor: '#DEDEDE',
                  }}
                />

                <StepCard
                  index="3."
                  title="上传图片DIY"
                  subtitle="轻松DIY，随心如意"
                  value={hasCompletedEditorStep ? '已完成设计' : undefined}
                  active={hasCompletedEditorStep}
                  showPreview
                  previewContent={canvasDraft?.summary.hasEditorContent
                    ? <DraftThumbnail draft={canvasDraft} width={scaleSize(46)} height={scaleSize(94)} />
                    : undefined}
                  previewResizeMode="contain"
                  selectedDescription="轻松DIY，随心如意"
                  onPress={() => {
                    if (!hasCompletedEffectStep || !hasCompletedMaterialStep) {
                      showToast('请先完成选择效果和选择规格');
                      return;
                    }

                    if (!currentDraftId) return;
                    if (!getAccessToken()) prepareGuestDiyLogin(currentDraftId);
                    if (!requireLogin('/diy-editor?draftId=' + encodeURIComponent(currentDraftId))) return;
                    handoffDiyDraftPreview(currentDraftId);
                    router.push({
                      pathname: '/diy-editor',
                      params: currentDraftId ? { draftId: currentDraftId } : undefined,
                    });
                  }}
                  scaleSize={scaleSize}
                />
              </View>
            </ScrollView>
          ) : null}

          <CraftBottomActions
            visible={activeHomePrimaryTab !== 'my-designs' && Boolean(currentDraftId) && hasCompletedCraftSteps}
            onPreview={handlePreviewDesign}
            onSubmit={handleOpenSubmitConfirm}
            previewing={previewing}
            submitting={submitting}
            bottomPadding={craftActionBottomPadding}
            bottomOffset={craftActionBottomOffset}
            scaleSize={scaleSize}
            hasPreviewBackground={hasPreviewBackground}
          />

        </View>
      </SelectionPageShell>
      {submittingDraftId ? <HomeDraftSubmit key={submittingDraftId} draftId={submittingDraftId}
        onSubmitted={handleSubmitted} onClose={handleCloseSubmit} /> : null}
      <HomeEntryOverlay
        showStartPanel={showHomeOverlay}
        onDraftCreated={handleHomeDraftCreated}
        unsupportedDeviceModel={unsupportedCurrentModel}
      />
      {!hasResolvedDraftOnce || creatingDraft || Boolean(transitioningMessage) ? (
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
            zIndex: 120,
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
      <DraftDeleteDialogModal
        visible={draftDeleteConfirmVisible}
        loading={Boolean(transitioningMessage)}
        onCancel={() => setDraftDeleteConfirmVisible(false)}
        onConfirm={() => {
          setDraftDeleteConfirmVisible(false);
          void resetDesignSelections();
        }}
      />
      {myDesignActionSheetConfig ? (
        <ConfirmActionSheet
          visible
          title={myDesignActionSheetConfig.title}
          description={myDesignActionSheetConfig.description}
          cancelLabel="取消"
          confirmLabel={myDesignActionSheetConfig.confirmLabel}
          onCancel={() => setMyDesignPendingAction(null)}
          onConfirm={() => {
            void handleConfirmMyDesignAction();
          }}
        />
      ) : null}
    </>
  );
}
