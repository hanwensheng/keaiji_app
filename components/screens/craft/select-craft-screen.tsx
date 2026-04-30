import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ImageSourcePropType } from 'react-native';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useFocusEffect } from '@react-navigation/native';

import { getAccessToken, unwrapApiResult } from '@/api';
import { appUserDesignApi } from '@/api/modules';
import { DiyEditorPreviewModal } from '@/components/diy-editor/diy-editor-preview-modal';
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
import { AppToast } from '@/components/ui/app-toast';
import { ConfirmActionSheet } from '@/components/ui/confirm-action-sheet';
import { loadAccountProfile } from '@/features/account';
import {
  clearActiveDiyDraftId,
  createDiyDraft,
  deleteDiyDraft,
  duplicateDiyDraft,
  loadDiyDraft,
  readDiyDraftIndex,
  resolveDiyDraftSession,
  saveDiyDraft,
  setActiveDiyDraftId,
} from '@/features/diy-editor/repository';
import type { DiyDraftIndexItem, DiyDraftSummary } from '@/features/diy-editor/types';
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
  /** 选中后展示在预览态下的补充说明。 */
  selectedDescription?: string;
  /** 点击卡片时触发。 */
  onPress: () => void;
  /** 设计稿缩放函数。 */
  scaleSize: (value: number) => number;
};

const SELECT_CRAFT_CONTENT_TOP_PADDING = 16;
const MY_DESIGNS_TAB_ID = '__my_designs__';

type CraftBottomActionsProps = {
  /** 是否展示底部操作区。 */
  visible: boolean;
  /** 点击预览。 */
  onPreview: () => void;
  /** 点击提交订单。 */
  onSubmit: () => void;
  /** 是否提交中。 */
  submitting?: boolean;
  /** 设计稿缩放函数。 */
  scaleSize: (value: number) => number;
};

/**
 * 首页一级页签。
 * `my-designs` 对应固定“我的设计”tab，`craft` 对应具体某个设计壳工作区。
 */
type HomePrimaryTabKey = 'my-designs' | 'craft';
type MyDesignPendingAction =
  | { type: 'delete'; draftId: string }
  | { type: 'duplicate'; draftId: string };

/**
 * 读取单个路由参数，兼容字符串数组。
 */
function getSingleParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function parseRemoteDesignId(draftId: string) {
  if (!draftId.startsWith('remote:')) {
    return null;
  }

  const remoteId = draftId.slice('remote:'.length).trim();
  return remoteId || null;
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
    <Svg width={scaleSize(14)} height={scaleSize(14)} viewBox="0 0 14 14" fill="none">
      <Circle cx="7" cy="7" r="6.5" stroke={dark ? '#FFFFFF' : '#222222'} />
      <Circle cx="7" cy="7" r="5" fill={dark ? '#FFFFFF' : '#222222'} />
      <Path
        d="M4.4 7.2L6.1 8.9L9.7 5.3"
        stroke={dark ? '#222222' : '#FFFFFF'}
        strokeWidth={1.2}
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
}: {
  scaleSize: (value: number) => number;
  source?: ImageSourcePropType;
}) {
  return (
    <View
      style={{
        width: scaleSize(36),
        height: scaleSize(72),
        borderRadius: scaleSize(10),
        overflow: 'hidden',
        backgroundColor: 'transparent',
      }}>
      {source ? (
        <Image source={source} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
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
  selectedDescription,
  onPress,
  scaleSize,
}: StepCardProps) {
  const primaryColor = active ? '#222222' : '#999999';
  const arrowColor = active ? '#222222' : '#CCCCCC';
  const withPreview = showPreview && Boolean(value);
  const shouldRenderPreviewImage = Boolean(previewSource);
  const cardHeight = withPreview ? scaleSize(142) : scaleSize(94);

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '100%',
        height: cardHeight,
        borderRadius: scaleSize(16),
        backgroundColor: '#F7F7F7',
        paddingLeft: scaleSize(20),
        paddingRight: scaleSize(20),
        paddingTop: scaleSize(24),
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text
          style={{
            color: primaryColor,
            fontSize: scaleSize(14),
            lineHeight: scaleSize(14),
            fontStyle: 'italic',
            fontWeight: active ? '700' : '500',
          }}>
          {index}
        </Text>
        <Text
          style={{
            marginLeft: scaleSize(20),
            color: primaryColor,
            fontSize: scaleSize(14),
            lineHeight: scaleSize(14),
            fontWeight: active ? '500' : '400',
          }}>
          {title}
        </Text>
      </View>

      <View
        style={{
          marginTop: scaleSize(20),
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: withPreview ? 'flex-start' : 'center',
        }}>
        {withPreview ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(14), flex: 1 }}>
            {shouldRenderPreviewImage ? (
              <StepPreview scaleSize={scaleSize} source={previewSource} />
            ) : null}
            <View style={{ gap: scaleSize(10), flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(6) }}>
                <CheckBadge scaleSize={scaleSize} />
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(12),
                    lineHeight: scaleSize(12),
                    fontWeight: '500',
                  }}>
                  {value}
                </Text>
              </View>
              <Text
                style={{
                  color: '#999999',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  fontWeight: '400',
                }}>
                {selectedDescription ?? subtitle}
              </Text>
            </View>
          </View>
        ) : (
          <Text
            style={{
              flex: 1,
              color: value ? '#222222' : '#999999',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(16),
              fontWeight: value ? '500' : '400',
            }}>
            {value ?? subtitle}
          </Text>
        )}

        <Svg width={scaleSize(12)} height={scaleSize(12)} viewBox="0 0 12 12" fill="none">
          <Path
            d="M3.2 2L7.3 6L3.2 10"
            stroke={arrowColor}
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    </Pressable>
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
        bottom: 0,
        backgroundColor: '#FFFFFF',
        paddingTop: scaleSize(10),
        paddingBottom: scaleSize(12),
        shadowColor: '#000000',
        shadowOpacity: 0.08,
        shadowRadius: scaleSize(10),
        shadowOffset: { width: 0, height: scaleSize(-2) },
        elevation: 8,
      }}>
      <View
        style={{
          width: scaleSize(335),
          alignSelf: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
        <Pressable
          onPress={onPreview}
          style={{
            width: scaleSize(100),
            height: scaleSize(50),
            borderRadius: 999,
            borderWidth: 1,
            borderColor: '#15171E',
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#15171E',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(20),
              fontWeight: '500',
            }}>
            预览
          </Text>
        </Pressable>

        <Pressable
          onPress={onSubmit}
          style={{
            width: scaleSize(220),
            height: scaleSize(50),
            borderRadius: 999,
            backgroundColor: '#15171E',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(20),
              fontWeight: '500',
            }}>
            {submitting ? '提交中...' : '提交订单'}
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
  const { scaleSize } = useDesignScale();
  const requireLogin = useRequireLogin();
  const params = useLocalSearchParams<{
    model?: string | string[];
    brand?: string | string[];
    draftId?: string | string[];
  }>();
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
  const [draftTabs, setDraftTabs] = useState<DiyDraftIndexItem[]>([]);
  const [myDesignItems, setMyDesignItems] = useState<MyDesignCardItem[]>([]);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const [hasResolvedDraftOnce, setHasResolvedDraftOnce] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [submitConfirmVisible, setSubmitConfirmVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [myDesignPendingAction, setMyDesignPendingAction] = useState<MyDesignPendingAction | null>(
    null
  );
  const draftHeaderTabs = useMemo(() => buildDraftTabLabels(draftTabs), [draftTabs]);
  const headerTabs = useMemo(
    () => [
      {
        draftId: MY_DESIGNS_TAB_ID,
        label: '我的设计',
        fullLabel: '我的设计',
        type: 'my-designs' as const,
      },
      ...draftHeaderTabs.map((item) => ({
        ...item,
        type: 'draft' as const,
      })),
    ],
    [draftHeaderTabs]
  );

  /**
   * 同步顶部多手机壳 tab 数据。
   */
  const hydrateDraftTabs = useCallback(async () => {
    const indexItems = await readDiyDraftIndex();
    setDraftTabs(indexItems);

    const compactLabelMap = new Map(
      buildDraftTabLabels(indexItems).map((item) => [item.draftId, item.label])
    );

    const localDesignItems = await Promise.all(
      indexItems.map(async (item) => {
        const draft = await loadDiyDraft(item.draftId);

        return {
          draftId: item.draftId,
          brandName: item.brandName,
          modelName: item.modelName,
          compactLabel: compactLabelMap.get(item.draftId) ?? item.modelName,
          effectLabel:
            draft?.product.effectLabel ??
            getOptionTitleByKey(EFFECT_OPTIONS, draft?.product.effectKey),
          materialLabel:
            draft?.product.materialLabel ??
            getOptionTitleByKey(MATERIAL_OPTIONS, draft?.product.materialKey),
          materialVariantLabel:
            draft?.product.materialVariantLabel ??
            getSecondaryTitleByKey(MATERIAL_VARIANTS, draft?.product.materialVariantKey),
          updatedAt: draft?.updatedAt ?? item.updatedAt,
          previewUri:
            draft?.renderedPreviewUri ??
            draft?.summary.renderedPreviewUri ??
            draft?.summary.coverPreviewUri ??
            item.coverPreviewUri,
        } satisfies MyDesignCardItem;
      })
    );

    let remoteDesignItems: MyDesignCardItem[] = [];

    if (getAccessToken()) {
      try {
        const profile = await loadAccountProfile();
        const numericUserId = Number(profile.userId);
        const result = await appUserDesignApi.findPageBySearch({
          pageNum: 1,
          pageSize: 60,
          userId: Number.isFinite(numericUserId) && numericUserId > 0 ? numericUserId : undefined,
        });
        const payload = unwrapApiResult<unknown>(result, {
          allowEmpty: true,
          fallbackMessage: '获取我的设计失败。',
        });
        const source =
          Array.isArray(payload)
            ? payload
            : payload && typeof payload === 'object'
              ? ((payload as Record<string, unknown>).list as unknown[]) ??
                ((payload as Record<string, unknown>).rows as unknown[]) ??
                ((payload as Record<string, unknown>).records as unknown[]) ??
                []
              : [];

        remoteDesignItems = source
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          .map((item, index) => {
            const pkId = item.pkId;
            const modelName =
              typeof item.modelName === 'string' && item.modelName.trim() ? item.modelName.trim() : '未命名机型';
            const updatedAt =
              typeof item.gmtCreate === 'string' && item.gmtCreate.trim()
                ? item.gmtCreate.trim().replace(' ', 'T')
                : new Date().toISOString();
            const previewUri =
              (typeof item.showImg === 'string' && item.showImg.trim() ? item.showImg.trim() : undefined) ??
              (typeof item.printImg1 === 'string' && item.printImg1.trim() ? item.printImg1.trim() : undefined) ??
              (typeof item.printImg2 === 'string' && item.printImg2.trim() ? item.printImg2.trim() : undefined);

            return {
              draftId: `remote:${typeof pkId === 'string' || typeof pkId === 'number' ? String(pkId) : index}`,
              brandName: typeof item.brandName === 'string' ? item.brandName : undefined,
              modelName,
              compactLabel: modelName,
              effectLabel: typeof item.printEffectName === 'string' ? item.printEffectName : undefined,
              materialLabel: typeof item.phoneCaseName === 'string' ? item.phoneCaseName : undefined,
              updatedAt,
              previewUri,
              readOnly: true,
            } satisfies MyDesignCardItem;
          });
      } catch {
        remoteDesignItems = [];
      }
    }

    const mergedById = new Map<string, MyDesignCardItem>();
    [...localDesignItems, ...remoteDesignItems].forEach((item) => {
      mergedById.set(item.draftId, item);
    });
    setMyDesignItems(Array.from(mergedById.values()));
  }, []);

  /**
   * 读取当前会话草稿。
   * 首页只负责恢复已有草稿，不再根据旧路由参数自动创建新草稿，
   * 避免删除最后一个设计后被残留参数重新拉起。
   */
  const hydrateDraft = useCallback(async () => {
    const routeDraftId = getSingleParam(params.draftId) ?? undefined;
    const routeModel = getSingleParam(params.model)?.trim() || undefined;
    const routeBrand = getSingleParam(params.brand)?.trim() || undefined;
    const nextDraft = await resolveDiyDraftSession({
      draftId: currentDraftId ?? routeDraftId,
      modelName: routeModel,
      brandName: routeBrand,
      createIfMissing: false,
    });

    if (!nextDraft) {
      if (routeDraftId || routeModel || routeBrand) {
        router.replace('/home');
      }

      setCurrentDraftId(null);
      setCurrentModel('选择手机型号');
      setSelectedEffectKey(null);
      setSelectedEffectLabel(null);
      setSelectedMaterialKey(null);
      setSelectedMaterialLabel(null);
      setSelectedVariantKey(null);
      setDiySummary(null);
      setActiveHomePrimaryTab('my-designs');
      await hydrateDraftTabs();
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
    if (!hasResolvedDraftOnce) {
      setActiveHomePrimaryTab('craft');
    }
    await hydrateDraftTabs();
    setHasResolvedDraftOnce(true);
  }, [
    currentDraftId,
    hasResolvedDraftOnce,
    hydrateDraftTabs,
    params.brand,
    params.draftId,
    params.model,
    router,
  ]);

  useEffect(() => {
    void hydrateDraft();
  }, [hydrateDraft]);

  useFocusEffect(
    useCallback(() => {
      void hydrateDraft();
    }, [hydrateDraft])
  );

  const selectedEffectTitle =
    selectedEffectLabel || getOptionTitleByKey(EFFECT_OPTIONS, selectedEffectKey);
  const selectedMaterialTitle =
    selectedMaterialLabel || getOptionTitleByKey(MATERIAL_OPTIONS, selectedMaterialKey);
  const selectedVariantTitle = getSecondaryTitleByKey(MATERIAL_VARIANTS, selectedVariantKey);
  const materialValue =
    selectedMaterialTitle && selectedVariantTitle
      ? `${selectedMaterialTitle} · ${selectedVariantTitle}`
      : selectedMaterialTitle || undefined;
  const latestDesignPreviewUri = diySummary?.renderedPreviewUri ?? diySummary?.coverPreviewUri;
  const designPreviewSource = latestDesignPreviewUri ? { uri: latestDesignPreviewUri } : undefined;
  const hasCompletedCraftSteps = Boolean(
    selectedEffectKey && selectedMaterialKey && diySummary?.hasEditorContent
  );
  const craftTabActive = activeHomePrimaryTab === 'craft' && Boolean(currentDraftId);
  const showHomeOverlay = hasResolvedDraftOnce && !currentDraftId && draftTabs.length === 0;
  const myDesignActionSheetConfig = useMemo(() => {
    if (myDesignPendingAction?.type === 'delete') {
      return {
        title: '删除设计',
        description: '删除后该设计将无法恢复，是否继续？',
        confirmLabel: '确认删除',
      };
    }

    if (myDesignPendingAction?.type === 'duplicate') {
      return {
        title: '复制设计',
        description: '将基于当前设计创建一个新的设计副本，是否继续？',
        confirmLabel: '确认复制',
      };
    }

    return null;
  }, [myDesignPendingAction]);

  useEffect(() => {
    if (!toastVisible) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setToastVisible(false);
    }, 1800);

    return () => clearTimeout(timer);
  }, [toastVisible]);

  /**
   * 展示工艺页里的弱提醒提示。
   */
  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setToastVisible(false);

    requestAnimationFrame(() => {
      setToastVisible(true);
    });
  }, []);

  /**
   * 点击顶部 tab 时切换当前激活草稿。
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

      await setActiveDiyDraftId(draftId);
      setCurrentDraftId(draftId);
      setActiveHomePrimaryTab('craft');
    },
    [currentDraftId]
  );

  /**
   * 基于当前机型快速新增一个空白设计草稿，并切换到新工作区。
   */
  const handleAddCurrentModelDesign = useCallback(async () => {
    try {
      const currentDraft = currentDraftId ? await loadDiyDraft(currentDraftId) : null;
      const nextModelName = currentDraft?.product.modelName ?? currentModel;
      const nextBrandName = currentDraft?.product.brandName;

      if (!nextModelName || nextModelName === '选择手机型号') {
        setActiveHomePrimaryTab('craft');
        router.push('/select-device-model');
        return;
      }

      const nextDraft = await createDiyDraft({
        modelName: nextModelName,
        brandName: nextBrandName,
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
      setActiveHomePrimaryTab('craft');
      await hydrateDraftTabs();
    } catch {
      showToast('添加失败，请稍后重试');
    }
  }, [currentDraftId, currentModel, hydrateDraftTabs, router, showToast]);

  /**
   * 预览当前最新成图。
   */
  const handlePreviewDesign = useCallback(() => {
    if (!latestDesignPreviewUri) {
      showToast('暂无可预览内容，请先完成图案设计');
      return;
    }

    setPreviewVisible(true);
  }, [latestDesignPreviewUri, showToast]);

  const handleOpenSubmitConfirm = useCallback(() => {
    if (!requireLogin()) {
      return;
    }

    setSubmitConfirmVisible(true);
  }, [requireLogin]);

  /**
   * 将当前草稿标记为已完成，供后续下单链路使用。
   */
  const handleSubmitOrder = useCallback(async () => {
    if (!currentDraftId) {
      return;
    }

    try {
      setSubmitting(true);
      const currentDraft = await loadDiyDraft(currentDraftId);

      if (!currentDraft) {
        throw new Error('draft not found');
      }

      currentDraft.status = 'ready';
      if (latestDesignPreviewUri) {
        currentDraft.renderedPreviewUri = latestDesignPreviewUri;
      }
      currentDraft.updatedAt = new Date().toISOString();

      const savedDraft = await saveDiyDraft(currentDraft);
      setDiySummary(savedDraft.summary);
      await hydrateDraftTabs();
      setSubmitConfirmVisible(false);
      router.push({
        pathname: '/order-confirm',
        params: {
          draftId: savedDraft.draftId,
        },
      });
    } catch {
      showToast('提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }, [currentDraftId, hydrateDraftTabs, latestDesignPreviewUri, router, showToast]);

  /**
   * 删除当前工艺草稿，并自动切换到下一个可用草稿。
   */
  const resetDesignSelections = async () => {
    if (!currentDraftId) {
      return;
    }

    await deleteDiyDraft(currentDraftId);
    const remainingDrafts = await readDiyDraftIndex();
    setDraftTabs(remainingDrafts);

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
  };

  /**
   * 处理“我的设计”页签内的删除/复制操作。
   */
  const handleConfirmMyDesignAction = useCallback(async () => {
    if (!myDesignPendingAction) {
      return;
    }

    try {
      if (myDesignPendingAction.type === 'delete') {
        const remoteDesignId = parseRemoteDesignId(myDesignPendingAction.draftId);

        if (remoteDesignId) {
          if (!getAccessToken()) {
            showToast('请先登录后再删除云端设计');
            return;
          }

          await appUserDesignApi.deleteById(/^\d+$/.test(remoteDesignId) ? Number(remoteDesignId) : remoteDesignId);
        } else {
          await deleteDiyDraft(myDesignPendingAction.draftId);
        }

        await hydrateDraft();
        showToast('已删除设计');
        return;
      }

      await duplicateDiyDraft(myDesignPendingAction.draftId);
      await hydrateDraft();
      showToast('已复制设计');
    } catch {
      showToast(myDesignPendingAction.type === 'delete' ? '删除失败，请稍后重试' : '复制失败，请稍后重试');
    } finally {
      setMyDesignPendingAction(null);
    }
  }, [hydrateDraft, myDesignPendingAction, showToast]);

  return (
    <>
      <SelectionPageShell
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
        showMoreActions={craftTabActive}>
        <View style={{ flex: 1 }}>
          {activeHomePrimaryTab === 'my-designs' ? (
            <MyDesignsPanel
              items={myDesignItems}
              onPressItem={(draftId) => {
                if (draftId.startsWith('remote:')) {
                  showToast('云端历史设计暂不支持编辑');
                  return;
                }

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
              onDuplicateItem={(draftId) => {
                if (draftId.startsWith('remote:')) {
                  showToast('云端历史设计暂不支持复制');
                  return;
                }

                setMyDesignPendingAction({
                  type: 'duplicate',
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
              }}>
              <View
                style={{
                  paddingHorizontal: scaleSize(20),
                  gap: scaleSize(12),
                  paddingBottom: hasCompletedCraftSteps ? scaleSize(88) : scaleSize(16),
                }}>
                <StepCard
                  index="1."
                  title="选择效果"
                  subtitle="选择手机壳效果"
                  value={selectedEffectTitle}
                  active={Boolean(selectedEffectKey)}
                  showPreview={false}
                  selectedDescription="已完成效果配置，可返回重新切换。"
                  onPress={() => router.push('/select-effect')}
                  scaleSize={scaleSize}
                />

                <StepCard
                  index="2."
                  title="选择材质"
                  subtitle="选择手机壳材质"
                  value={materialValue}
                  active={Boolean(selectedMaterialKey)}
                  showPreview={false}
                  selectedDescription="已完成材质配置，可返回重新切换。"
                  onPress={() => router.push('/select-material')}
                  scaleSize={scaleSize}
                />

                <StepCard
                  index="3."
                  title="选择图案"
                  subtitle="上传或选择图片"
                  value={diySummary?.hasEditorContent ? '已完成图案设计' : undefined}
                  active={Boolean(diySummary?.hasEditorContent)}
                  showPreview={Boolean(diySummary?.hasEditorContent)}
                  previewSource={designPreviewSource}
                  selectedDescription="已完成图案设计，可返回继续编辑。"
                  onPress={() => {
                    if (!selectedEffectKey || !selectedMaterialKey) {
                      showToast('请先完成选择效果和选择材质');
                      return;
                    }

                    router.push('/diy-editor');
                  }}
                  scaleSize={scaleSize}
                />
              </View>
            </ScrollView>
          ) : null}

          <CraftBottomActions
            visible={craftTabActive && hasCompletedCraftSteps}
            onPreview={handlePreviewDesign}
            onSubmit={handleOpenSubmitConfirm}
            submitting={submitting}
            scaleSize={scaleSize}
          />

          <AppToast
            visible={!showHomeOverlay && toastVisible}
            message={toastMessage}
            bottomOffset={scaleSize(110)}
          />
        </View>
      </SelectionPageShell>
      <HomeEntryOverlay showStartPanel={showHomeOverlay} />
      <DiyEditorPreviewModal
        visible={previewVisible}
        imageUri={latestDesignPreviewUri}
        onClose={() => setPreviewVisible(false)}
      />
      <ConfirmActionSheet
        visible={submitConfirmVisible}
        title="提交确认"
        description="您确定完成了手机壳设计吗?"
        cancelLabel="继续编辑"
        confirmLabel="提交订单"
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
