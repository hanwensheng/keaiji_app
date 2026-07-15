import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ImageResizeMode, ImageSourcePropType } from 'react-native';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useFocusEffect } from '@react-navigation/native';

import { debugLog, getAccessToken } from '@/api';
import { HomeEntryOverlay } from '@/components/home/home-entry-overlay';
import { MyDesignsPanel, type MyDesignCardItem } from '@/components/home/my-designs-panel';
import { SelectionPageShell } from '@/components/select/selection-page-shell';
import {
  EFFECT_OPTIONS,
  MATERIAL_OPTIONS,
  MATERIAL_VARIANTS,
  getOptionTitleByKey,
  getSecondaryTitleByKey,
} from '@/components/select/select-options';
import { ConfirmActionSheet } from '@/components/ui/confirm-action-sheet';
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
import { backfillDiyDraftCatalogIdentity } from '@/features/diy-editor/catalog-identity';
import {
  clearActiveDiyDraftId,
  createDiyDraft,
  deleteDiyDraft,
  loadDiyDraft,
  readDiyDraftIndex,
  resolveDiyDraftSession,
  setActiveDiyDraftId,
} from '@/features/diy-editor/repository';
import { buildDiyPreviewTextures, createPreviewSession } from '@/features/diy-editor/preview-session';
import type { DiyDraft, DiyDraftIndexItem, DiyDraftSummary } from '@/features/diy-editor/types';
import { useCurrentDeviceModel } from '@/hooks/use-current-device-model';
import { useCurrentRouteReturnTo } from '@/hooks/use-current-route-return-to';
import { loadOrderRecords, type OrderRecord } from '@/features/order';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useRequireLogin } from '@/hooks/use-require-login';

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
const MY_DESIGNS_TAB_ID = '__my_designs__';
const HOME_TAB_BAR_FLOATING_HEIGHT = 60;
const HOME_TAB_BAR_TOP_PADDING = 8;
const CRAFT_ACTION_TAB_BAR_GAP = 10;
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
};

/**
 * 首页一级页签。
 * `my-designs` 对应固定“我的设计”tab，`craft` 对应具体某个设计壳工作区。
 */
type HomePrimaryTabKey = 'my-designs' | 'craft';
type MyDesignPendingAction = { type: 'delete'; draftId: string };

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
  resizeMode = 'contain',
}: {
  scaleSize: (value: number) => number;
  source?: ImageSourcePropType;
  resizeMode?: ImageResizeMode;
}) {
  const width = scaleSize(56);
  const height = scaleSize(94);
  const radius = scaleSize(12);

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
        <Image source={source} style={{ width: '100%', height: '100%' }} resizeMode={resizeMode} />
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
  previewResizeMode = 'contain',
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
        minHeight: scaleSize(138),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingLeft: scaleSize(18),
        paddingRight: scaleSize(18),
        paddingTop: scaleSize(16),
        paddingBottom: scaleSize(16),
      }}>
      <View style={{ flex: 1, minWidth: 0, paddingRight: scaleSize(16), justifyContent: 'flex-start' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            style={{
              color: titleColor,
              fontSize: scaleSize(12),
              fontStyle: 'italic',
              fontWeight: '600',
            }}>
            {index}
          </Text>
          <Text
            style={{
              marginLeft: scaleSize(8),
              color: titleColor,
              fontSize: scaleSize(13),
              fontWeight: '600',
            }}>
              {title}
          </Text>
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: scaleSize(18),
          }}>
          <View style={{ flex: 1, minWidth: 0, paddingRight: scaleSize(12) }}>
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

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: scaleSize(8),
            }}>
            <CheckBadge scaleSize={scaleSize} dark={active} />

            <Svg width={scaleSize(10)} height={scaleSize(10)} viewBox="0 0 12 12" fill="none">
              <Path
                d="M3.2 2L7.3 6L3.2 10"
                stroke="#6F6F6F"
                strokeWidth={1.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        </View>
      </View>

      {onPressPreview && shouldShowPreview ? (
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
      )}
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

function isPaidDesignOrder(order: OrderRecord) {
  return (
    Boolean(order.paidAt) ||
    order.status === 'pending-shipment' ||
    order.status === 'pending-receive' ||
    order.status === 'completed'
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
          width: scaleSize(335),
          alignSelf: 'center',
          flexDirection: 'row',
          justifyContent: 'flex-start',
          alignItems: 'center',
          gap: scaleSize(12),
        }}>
        <Pressable
          onPress={onPreview}
          disabled={previewing}
          style={{
            width: scaleSize(132),
            height: scaleSize(50),
            borderRadius: 999,
            borderWidth: scaleSize(1.4),
            borderColor: previewing ? '#B8B8B8' : '#15171E',
            backgroundColor: previewing ? '#F7F7F7' : '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {previewing ? (
            <ActivityIndicator size="small" color="#15171E" />
          ) : (
            <Text
              style={{
                color: '#15171E',
                fontSize: scaleSize(15),
                fontWeight: '600',
                textDecorationLine: 'none',
              }}>
              预览
            </Text>
          )}
        </Pressable>

        <Pressable
          onPress={onSubmit}
          style={{
            width: scaleSize(191),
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
  const router = useRouter();
  const currentDeviceModel = useCurrentDeviceModel();
  const currentReturnTo = useCurrentRouteReturnTo();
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
  }>();
  const routeBrand = getSingleParam(params.brand)?.trim() || undefined;
  const routeTab = getSingleParam(params.tab);
  const [selectedEffectKey, setSelectedEffectKey] = useState<string | null>(null);
  const [selectedEffectLabel, setSelectedEffectLabel] = useState<string | null>(null);
  const [selectedMaterialKey, setSelectedMaterialKey] = useState<string | null>(null);
  const [selectedMaterialLabel, setSelectedMaterialLabel] = useState<string | null>(null);
  const [selectedVariantKey, setSelectedVariantKey] = useState<string | null>(null);
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(
    getSingleParam(params.draftId) ?? null
  );
  const [activeHomePrimaryTab, setActiveHomePrimaryTab] = useState<HomePrimaryTabKey>(
    getSingleParam(params.draftId) ? 'craft' : 'my-designs'
  );
  const [currentModel, setCurrentModel] = useState(
    getSingleParam(params.model)?.trim() || '选择手机型号'
  );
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
  const [hasResolvedDraftOnce, setHasResolvedDraftOnce] = useState(false);
  const [submitConfirmVisible, setSubmitConfirmVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [transitioningMessage, setTransitioningMessage] = useState<string | null>(null);
  const [myDesignPendingAction, setMyDesignPendingAction] = useState<MyDesignPendingAction | null>(
    null
  );
  const previewOpeningRef = useRef(false);
  /**
   * 顶部 tab 切换时记录最新一次目标 draftId，用于在异步加载回调里
   * 丢弃过期结果，避免快速连续点击多个 tab 时旧加载结果覆盖新状态。
   */
  const pendingDraftLoadRef = useRef<string | null>(null);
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

      if (myDesignItems.length === 0) {
        return tabs;
      }

      return [
        {
          draftId: MY_DESIGNS_TAB_ID,
          label: '我的设计',
          fullLabel: '我的设计',
          type: 'my-designs' as const,
        },
        ...tabs.filter((item) => item.draftId !== MY_DESIGNS_TAB_ID),
      ];
    },
    [draftHeaderTabs, myDesignItems.length]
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
      selectedMaterial?.previewImageUris[0];

    return previewUri ? { uri: previewUri } : undefined;
  }, [previewModelAssets.caseMaterialImageUri, selectedMaterial]);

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
   * 同步本地草稿集合：未支付草稿留在顶部待提交，已支付订单关联草稿进入“我的设计”。
   *
   * 性能要点：
   * - `readDiyDraftIndex` 内部已对每个草稿做过一次完整文件加载并把 brandName/
   *   brandLogoUri/coverPreviewUri 写入索引项。pending 草稿展示只需要这些字段，
   *   因此不再为每个 pending 草稿再 `loadDiyDraft`，避免 N 次重复的 JSON 解析
   *   与 `buildDraftSummary` 全量聚合（这是多机型工作区切换/新增卡顿的主因）。
   * - paid 草稿仍需要完整草稿来拿 effectLabel/materialLabel/renderedPreviewUri，
   *   索引里没有，保留 loadDiyDraft。
   * - 仅在确实存在缺少 brandLogo 的草稿时才拉取 catalog 品牌列表回填，
   *   常态下整次刷新可以完全跳过这个网络/缓存请求。
   * - index、订单、catalog、paid 全部并发，不再串行 await。
   */
  const hydrateDraftTabs = useCallback(async () => {
    const [indexItems, orders] = await Promise.all([
      readDiyDraftIndex(),
      loadOrderRecords().catch(() => [] as OrderRecord[]),
    ]);

    const paidDraftIds = new Set(
      orders
        .filter(isPaidDesignOrder)
        .map((order) => order.product.draftId)
        .filter((draftId): draftId is string => Boolean(draftId))
    );
    const pendingDraftItems = indexItems.filter((item) => !paidDraftIds.has(item.draftId));
    const paidDraftItems = indexItems.filter((item) => paidDraftIds.has(item.draftId));

    // 仅在确实需要回填 logo 时才请求品牌目录，避免每次切换工作区都触发一次。
    const needsBrandLogoFallback =
      paidDraftItems.some((item) => !item.brandLogoUri) ||
      pendingDraftItems.some((item) => !item.brandLogoUri);
    const catalogBrandsPromise: Promise<CatalogBrand[]> = needsBrandLogoFallback
      ? listCatalogBrands().catch(() => [] as CatalogBrand[])
      : Promise.resolve([]);

    const paidLoadPromise = Promise.all(
      paidDraftItems.map(async (item) => {
        const draft = await loadDiyDraft(item.draftId);

        if (!draft) {
          return null;
        }

        return { item, draft };
      })
    );

    const [catalogBrands, paidLoaded] = await Promise.all([catalogBrandsPromise, paidLoadPromise]);

    const paidDesignItems: MyDesignCardItem[] = paidLoaded
      .filter((entry): entry is { item: DiyDraftIndexItem; draft: NonNullable<Awaited<ReturnType<typeof loadDiyDraft>>> } => entry !== null)
      .map(({ item, draft }) => ({
        draftId: draft.draftId,
        brandName: draft.product.brandName,
        modelName: draft.product.modelName,
        compactLabel: buildCompactLabel(draft.product.modelName),
        effectLabel: draft.product.effectLabel,
        materialLabel: draft.product.materialLabel,
        updatedAt: draft.updatedAt,
        brandLogoUri:
          draft.product.brandLogoUri ??
          item.brandLogoUri ??
          resolveBrandLogoFromCatalog(draft.product.brandName ?? item.brandName, catalogBrands),
        previewUri:
          draft.renderedPreviewUri ??
          draft.summary.renderedPreviewUri ??
          draft.summary.coverPreviewUri ??
          item.coverPreviewUri,
      }));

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
      paidDraftIds,
      pendingDraftItems,
      paidDesignItems,
    };
  }, []);

  /**
   * 读取当前会话草稿。
   * 首页只负责恢复已有草稿，不再根据旧路由参数自动创建新草稿，
   * 避免删除最后一个设计后被残留参数重新拉起。
   */
  const hydrateDraft = useCallback(async () => {
    const routeDraftId = getSingleParam(params.draftId) ?? undefined;
    const routeModel = getSingleParam(params.model)?.trim() || undefined;
    const nextDraft = await resolveDiyDraftSession({
      // 仅在路由显式指定草稿时走强指定恢复；从子页面返回时应优先跟随 activeDraftId，
      // 避免页面内遗留的旧 currentDraftId 把刚新建/切换完成的新草稿覆盖回去。
      draftId: routeDraftId,
      modelName: routeModel,
      brandName: routeBrand,
      createIfMissing: false,
    });

    if (!nextDraft) {
      if (routeDraftId || routeModel || routeBrand) {
        router.replace('/home');
      }

      const nextDraftTabsResult = await hydrateDraftTabs();
      setDraftTabs(nextDraftTabsResult.pendingDraftItems);
      setMyDesignItems(nextDraftTabsResult.paidDesignItems);
      setCurrentDraftId(null);
      setCurrentModel('选择手机型号');
      setSelectedEffectKey(null);
      setSelectedEffectLabel(null);
      setSelectedMaterialKey(null);
      setSelectedMaterialLabel(null);
      setSelectedVariantKey(null);
      setDiySummary(null);
      setPreviewModelAssets({});
      setActiveHomePrimaryTab('my-designs');
      setHasResolvedDraftOnce(true);
      return;
    }

    const nextDraftTabsResult = await hydrateDraftTabs();
    const paidDraftIds = nextDraftTabsResult.paidDraftIds;
    setDraftTabs(nextDraftTabsResult.pendingDraftItems);
    setMyDesignItems(nextDraftTabsResult.paidDesignItems);

    if (paidDraftIds.has(nextDraft.draftId)) {
      await clearActiveDiyDraftId();
      setCurrentDraftId(null);
      setCurrentModel('选择手机型号');
      setSelectedEffectKey(null);
      setSelectedEffectLabel(null);
      setSelectedMaterialKey(null);
      setSelectedMaterialLabel(null);
      setSelectedVariantKey(null);
      setDiySummary(null);
      setPreviewModelAssets({});
      setActiveHomePrimaryTab('my-designs');
      setHasResolvedDraftOnce(true);
      return;
    }

    setCurrentDraftId(nextDraft.draftId);
    setCurrentModel(nextDraft.product.modelName);
    setSelectedEffectKey(nextDraft.product.effectKey ?? null);
    setSelectedEffectLabel(nextDraft.product.effectLabel ?? null);
    setSelectedMaterialKey(nextDraft.product.materialKey ?? null);
    setSelectedMaterialLabel(nextDraft.product.materialLabel ?? null);
    setSelectedVariantKey(nextDraft.product.materialVariantKey ?? null);
    setDiySummary(nextDraft.summary);
    setPreviewModelAssets({
      caseBackImageUri: nextDraft.product.caseBackImageUri,
      caseBaseImageUri: nextDraft.product.caseBaseImageUri,
      caseMaterialImageUri: nextDraft.product.caseMaterialImageUri,
      caseMaskImageUri: nextDraft.product.caseMaskImageUri,
      caseModelGlbUri: nextDraft.product.caseModelGlbUri,
      craftMode: nextDraft.product.craftMode,
    });
    if (!hasResolvedDraftOnce) {
      setActiveHomePrimaryTab(routeTab === 'my-designs' ? 'my-designs' : 'craft');
    }
    setHasResolvedDraftOnce(true);
  }, [
    hasResolvedDraftOnce,
    hydrateDraftTabs,
    params.draftId,
    params.model,
    router,
    routeBrand,
    routeTab,
  ]);

  const handleHydrateDraftError = useCallback(() => {
    setCurrentDraftId(null);
    setCurrentModel('选择手机型号');
    setSelectedEffectKey(null);
    setSelectedEffectLabel(null);
    setSelectedMaterialKey(null);
    setSelectedMaterialLabel(null);
    setSelectedVariantKey(null);
    setDiySummary(null);
    setPreviewModelAssets({});
    setActiveHomePrimaryTab('my-designs');
    setCreatingDraft(false);
    setTransitioningMessage(null);
    setHasResolvedDraftOnce(true);
  }, []);

  const handleHomeDraftCreated = useCallback((nextDraft: DiyDraft) => {
    setCurrentDraftId(nextDraft.draftId);
    setCurrentModel(nextDraft.product.modelName);
    setSelectedEffectKey(nextDraft.product.effectKey ?? null);
    setSelectedEffectLabel(nextDraft.product.effectLabel ?? null);
    setSelectedMaterialKey(nextDraft.product.materialKey ?? null);
    setSelectedMaterialLabel(nextDraft.product.materialLabel ?? null);
    setSelectedVariantKey(nextDraft.product.materialVariantKey ?? null);
    setDiySummary(nextDraft.summary);
    setPreviewModelAssets({
      caseBackImageUri: nextDraft.product.caseBackImageUri,
      caseBaseImageUri: nextDraft.product.caseBaseImageUri,
      caseMaterialImageUri: nextDraft.product.caseMaterialImageUri,
      caseMaskImageUri: nextDraft.product.caseMaskImageUri,
      caseModelGlbUri: nextDraft.product.caseModelGlbUri,
      craftMode: nextDraft.product.craftMode,
    });
    setActiveHomePrimaryTab('craft');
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
  }, []);

  useEffect(() => {
    void hydrateDraft().catch(handleHydrateDraftError);
  }, [handleHydrateDraftError, hydrateDraft]);

  useEffect(() => {
    void hydrateCatalogOptions();
  }, [hydrateCatalogOptions]);

  useEffect(() => {
    if (hasResolvedDraftOnce && activeHomePrimaryTab === 'my-designs' && myDesignItems.length === 0 && currentDraftId) {
      setActiveHomePrimaryTab('craft');
    }
  }, [activeHomePrimaryTab, currentDraftId, hasResolvedDraftOnce, myDesignItems.length]);

  useFocusEffect(
    useCallback(() => {
      previewOpeningRef.current = false;
      setPreviewing(false);
      void hydrateDraft().catch(handleHydrateDraftError);
      void hydrateCatalogOptions();
    }, [handleHydrateDraftError, hydrateCatalogOptions, hydrateDraft])
  );

  const selectedEffectTitle =
    selectedEffectLabel || getOptionTitleByKey(EFFECT_OPTIONS, selectedEffectKey);
  const selectedMaterialTitle =
    selectedMaterialLabel || getOptionTitleByKey(MATERIAL_OPTIONS, selectedMaterialKey);
  const selectedVariantTitle = getSecondaryTitleByKey(MATERIAL_VARIANTS, selectedVariantKey);
  const materialValue =
    selectedMaterialTitle && selectedVariantTitle
      ? selectedMaterialTitle
      : selectedMaterialTitle || undefined;
  const latestDesignPreviewUri = diySummary?.renderedPreviewUri ?? diySummary?.coverPreviewUri;
  const designPreviewSource =
    diySummary?.hasEditorContent && latestDesignPreviewUri ? { uri: latestDesignPreviewUri } : undefined;
  const hasCompletedEffectStep = Boolean(selectedEffectKey || selectedEffectLabel || diySummary?.hasEffectSelection);
  const hasCompletedMaterialStep = Boolean(
    selectedMaterialKey || selectedMaterialLabel || selectedVariantKey || diySummary?.hasMaterialSelection
  );
  const hasCompletedEditorStep = Boolean(diySummary?.hasEditorContent);
  const hasGeneratedPrintImages = Boolean(
    diySummary?.printImg1Uri && (previewModelAssets.craftMode !== 'dual' || diySummary.printImg2Uri)
  );
  const hasCompletedCraftSteps = hasCompletedEffectStep && hasCompletedMaterialStep && hasCompletedEditorStep;
  const craftTabActive = activeHomePrimaryTab === 'craft' && Boolean(currentDraftId);
  const showHomeOverlay = hasResolvedDraftOnce && !currentDraftId && draftTabs.length === 0 && myDesignItems.length === 0;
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
        setActiveHomePrimaryTab('my-designs');
        return;
      }

      if (draftId === currentDraftId) {
        setActiveHomePrimaryTab('craft');
        return;
      }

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
        setSelectedVariantKey(nextDraft.product.materialVariantKey ?? null);
        setDiySummary(nextDraft.summary);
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
    [currentDraftId]
  );

  /**
   * 基于当前设备快速新增一个空白设计草稿，并切换到新工作区。
   * 先走设备识别直开逻辑，识别不到时再回退到当前工作区机型复制。
   */
  const handleAddCurrentModelDesign = useCallback(async () => {
    try {
      setCreatingDraft(true);
      const supportedDeviceResult = await resolveSupportedDeviceByModel(currentDeviceModel);

      if (supportedDeviceResult.status === 'supported') {
        const nextDraft = await createDraftFromSupportedDevice(
          supportedDeviceResult.matched.brand,
          supportedDeviceResult.matched.model
        );

        await setActiveDiyDraftId(nextDraft.draftId);
        setCurrentDraftId(nextDraft.draftId);
        setCurrentModel(nextDraft.product.modelName);
        setSelectedEffectKey(nextDraft.product.effectKey ?? null);
        setSelectedEffectLabel(nextDraft.product.effectLabel ?? null);
        setSelectedMaterialKey(nextDraft.product.materialKey ?? null);
        setSelectedMaterialLabel(nextDraft.product.materialLabel ?? null);
        setSelectedVariantKey(nextDraft.product.materialVariantKey ?? null);
        setDiySummary(nextDraft.summary);
        setPreviewModelAssets({
          caseBackImageUri: nextDraft.product.caseBackImageUri,
          caseBaseImageUri: nextDraft.product.caseBaseImageUri,
          caseMaterialImageUri: nextDraft.product.caseMaterialImageUri,
          caseMaskImageUri: nextDraft.product.caseMaskImageUri,
          caseModelGlbUri: nextDraft.product.caseModelGlbUri,
          craftMode: nextDraft.product.craftMode,
        });
        setActiveHomePrimaryTab('craft');
        const tabResult1 = await hydrateDraftTabs();
        setDraftTabs(tabResult1.pendingDraftItems);
        setMyDesignItems(tabResult1.paidDesignItems);
        return;
      }

      const loadedCurrentDraft = currentDraftId ? await loadDiyDraft(currentDraftId) : null;
      const currentDraft = loadedCurrentDraft
        ? await backfillDiyDraftCatalogIdentity(loadedCurrentDraft)
        : null;
      const nextModelName = currentDraft?.product.modelName ?? currentModel;
      const nextBrandName = currentDraft?.product.brandName;

      if (!nextModelName || nextModelName === '选择手机型号') {
        setActiveHomePrimaryTab('craft');
        showToast('当前设备机型暂未识别，请手动选择手机型号');
        router.push('/select-device-model');
        return;
      }

      const nextDraft = await createDiyDraft({
        brandId: currentDraft?.product.brandId,
        modelName: nextModelName,
        modelId: currentDraft?.product.modelId,
        brandName: nextBrandName,
        brandLogoUri: currentDraft?.product.brandLogoUri,
        caseBaseImageUri: currentDraft?.product.caseBaseImageUri,
        caseBackImageUri: currentDraft?.product.caseBackImageUri,
        caseLineImageUri: currentDraft?.product.caseLineImageUri,
        caseMaskImageUri: currentDraft?.product.caseMaskImageUri,
        caseModelGlbUri: currentDraft?.product.caseModelGlbUri,
        craftMode: 'single',
      });

      await setActiveDiyDraftId(nextDraft.draftId);
      setCurrentDraftId(nextDraft.draftId);
      setCurrentModel(nextDraft.product.modelName);
      setSelectedEffectKey(nextDraft.product.effectKey ?? null);
      setSelectedEffectLabel(nextDraft.product.effectLabel ?? null);
      setSelectedMaterialKey(nextDraft.product.materialKey ?? null);
      setSelectedMaterialLabel(nextDraft.product.materialLabel ?? null);
      setSelectedVariantKey(nextDraft.product.materialVariantKey ?? null);
      setDiySummary(nextDraft.summary);
      setPreviewModelAssets({
        caseBackImageUri: nextDraft.product.caseBackImageUri,
        caseBaseImageUri: nextDraft.product.caseBaseImageUri,
        caseMaterialImageUri: nextDraft.product.caseMaterialImageUri,
        caseMaskImageUri: nextDraft.product.caseMaskImageUri,
        caseModelGlbUri: nextDraft.product.caseModelGlbUri,
        craftMode: nextDraft.product.craftMode,
      });
      setActiveHomePrimaryTab('craft');
      const tabResult2 = await hydrateDraftTabs();
      setDraftTabs(tabResult2.pendingDraftItems);
      setMyDesignItems(tabResult2.paidDesignItems);
    } catch {
      showToast('添加失败，请稍后重试');
    } finally {
      setCreatingDraft(false);
    }
  }, [currentDeviceModel, currentDraftId, currentModel, hydrateDraftTabs, router, showToast]);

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

    if (!nextDesignPreviewUri) {
      showToast('暂无可预览内容，请先完成图案设计');
      return;
    }

    if (latestDraft) {
      setDiySummary(nextSummary);
      setPreviewModelAssets(nextPreviewAssets);
      setCurrentModel(latestDraft.product.modelName);
      setSelectedEffectKey(latestDraft.product.effectKey ?? null);
      setSelectedEffectLabel(latestDraft.product.effectLabel ?? null);
      setSelectedMaterialKey(latestDraft.product.materialKey ?? null);
      setSelectedMaterialLabel(latestDraft.product.materialLabel ?? null);
      setSelectedVariantKey(latestDraft.product.materialVariantKey ?? null);
    }

    previewOpeningRef.current = true;
    setPreviewing(true);

    try {
      const previewTextures = buildDiyPreviewTextures({
        craftMode: nextPreviewAssets.craftMode,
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
        ...previewTextures,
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

  const handleOpenSubmitConfirm = useCallback(() => {
    const orderConfirmReturnTo = currentDraftId
      ? `/order-confirm?draftId=${encodeURIComponent(currentDraftId)}`
      : currentReturnTo || '/home';

    if (
      !requireLogin(orderConfirmReturnTo)
    ) {
      return;
    }

    if (!hasGeneratedPrintImages) {
      showToast('请先进入编辑器点击提交制作，生成下单图');
      return;
    }

    setSubmitConfirmVisible(true);
  }, [currentDraftId, currentReturnTo, hasGeneratedPrintImages, requireLogin, showToast]);

  /**
   * 当前草稿已在编辑器提交时持久化，这里只负责进入下单链路。
   */
  const handleSubmitOrder = useCallback(async () => {
    if (!currentDraftId) {
      return;
    }

    if (!getAccessToken()) {
      setSubmitConfirmVisible(false);
      router.replace({
        pathname: '/mine-login',
        params: {
          returnTo: `/order-confirm?draftId=${encodeURIComponent(currentDraftId)}`,
        },
      });
      return;
    }

    try {
      setSubmitting(true);
      setSubmitConfirmVisible(false);
      router.push({
        pathname: '/order-confirm',
        params: {
          draftId: currentDraftId,
        },
      });
    } catch (error) {
      debugLog(
        'select-craft',
        'open order confirmation failed',
        {
          draftId: currentDraftId,
          message: error instanceof Error ? error.message : String(error),
        },
        'error'
      );
      showToast('提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }, [currentDraftId, router, showToast]);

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
      setMyDesignItems(nextDraftTabsResult.paidDesignItems);

      if (remainingDrafts[0]?.draftId) {
        await setActiveDiyDraftId(remainingDrafts[0].draftId);
        setCurrentDraftId(remainingDrafts[0].draftId);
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
      setSelectedVariantKey(null);
      setDiySummary(null);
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
      await deleteDiyDraft(myDesignPendingAction.draftId);
      await hydrateDraft();
      showToast('已删除设计');
    } catch {
      showToast('删除失败，请稍后重试');
    } finally {
      setTransitioningMessage(null);
      setMyDesignPendingAction(null);
    }
  }, [hydrateDraft, myDesignPendingAction, showToast]);

  return (
    <>
      <SelectionPageShell
        hidden={showHomeOverlay}
        model={currentModel}
        onAddOtherModel={() => {
          setActiveHomePrimaryTab('craft');
          router.push('/select-device-model');
        }}
        onAddCurrentModel={() => {
          void handleAddCurrentModelDesign();
        }}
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
        activeDraftId={activeHomePrimaryTab === 'my-designs' ? MY_DESIGNS_TAB_ID : currentDraftId}
        onSelectTab={handleSelectDraftTab}
        showMoreActions={craftTabActive}
        showMyDesignsShortcut={myDesignItems.length > 0}>
        <View style={{ flex: 1, position: 'relative' }}>
          {activeHomePrimaryTab === 'my-designs' && !showHomeOverlay ? (
            <MyDesignsPanel
              items={myDesignItems}
              onPressItem={(draftId) => {
                router.push({
                  pathname: '/my-design-detail',
                  params: {
                    draftId,
                  },
                });
              }}
              onLongPressItem={(draftId) => {
                setMyDesignPendingAction({
                  type: 'delete',
                  draftId,
                });
              }}
            />
          ) : currentDraftId ? (
            <ScrollView
              bounces={false}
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
                  previewResizeMode="cover"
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
                  title="选择手机壳材质"
                  subtitle="素肌壳质感高级/晶透壳简约"
                  value={materialValue}
                  secondaryValue={selectedVariantTitle || undefined}
                  active={hasCompletedMaterialStep}
                  showPreview
                  previewSource={selectedMaterialPreviewSource}
                  previewResizeMode="cover"
                  selectedDescription="素肌壳质感高级/晶透壳简约"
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
                  previewSource={designPreviewSource}
                  previewResizeMode="contain"
                  selectedDescription="轻松DIY，随心如意"
                  onPress={() => {
                    if (!hasCompletedEffectStep || !hasCompletedMaterialStep) {
                      showToast('请先完成选择效果和选择材质');
                      return;
                    }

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
          />

        </View>
      </SelectionPageShell>
      <HomeEntryOverlay
        showStartPanel={showHomeOverlay}
        onDraftCreated={handleHomeDraftCreated}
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
      <ConfirmActionSheet
        visible={submitConfirmVisible}
        title="提交确认"
        description="您确定完成了手机壳设计吗?"
        cancelLabel="继续编辑"
        confirmLabel="发起订单"
        loading={submitting}
        loadingLabel="提交中..."
        onCancel={() => setSubmitConfirmVisible(false)}
        onConfirm={() => {
          void handleSubmitOrder();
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
