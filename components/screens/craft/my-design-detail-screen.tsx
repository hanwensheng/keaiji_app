import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { AppToast } from '@/components/ui/app-toast';
import { ConfirmActionSheet } from '@/components/ui/confirm-action-sheet';
import { AppleLogo } from '@/components/select/selection-page-shell';
import { duplicateDiyDraft, loadDiyDraft } from '@/features/diy-editor/repository';
import type { DiyDraft } from '@/features/diy-editor/types';
import { useDesignScale } from '@/hooks/use-design-scale';

const DETAIL_PLACEHOLDER_IMAGE = require('@/assets/images/default-phone.png');

/**
 * 返回按钮图标。
 */
function BackIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5L8 12L15 19"
        stroke="#222222"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 详情页型号后的小辅助图标。
 */
function DuplicateIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12" fill="none">
      <Path
        d="M4.5 3H8.2C8.64 3 9 3.36 9 3.8V7.5"
        stroke="#222222"
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3.8 4H7.2C7.64 4 8 4.36 8 4.8V8.2C8 8.64 7.64 9 7.2 9H3.8C3.36 9 3 8.64 3 8.2V4.8C3 4.36 3.36 4 3.8 4Z"
        stroke="#222222"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 华为品牌小图标。
 */
function HuaweiMark({ size, color = '#222222' }: { size: number; color?: string }) {
  const petal = { width: size * 0.22, height: size * 0.38 };

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {[
        { top: size * 0.04, left: size * 0.39, rotate: '0deg' },
        { top: size * 0.16, left: size * 0.18, rotate: '-38deg' },
        { top: size * 0.16, left: size * 0.6, rotate: '38deg' },
        { top: size * 0.38, left: size * 0.1, rotate: '-60deg' },
        { top: size * 0.38, left: size * 0.69, rotate: '60deg' },
      ].map((item, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            top: item.top,
            left: item.left,
            width: petal.width,
            height: petal.height,
            borderRadius: size,
            backgroundColor: color,
            transform: [{ rotate: item.rotate }],
          }}
        />
      ))}
    </View>
  );
}

/**
 * 根据品牌渲染详情页里的品牌图标。
 */
function BrandDetailMark({
  brandName,
  size,
}: {
  brandName?: string;
  size: number;
}) {
  const normalizedBrand = brandName?.trim().toLowerCase();

  if (normalizedBrand?.includes('华为') || normalizedBrand?.includes('huawei')) {
    return <HuaweiMark size={size} color="#222222" />;
  }

  return <AppleLogo size={size} color="#222222" />;
}

/**
 * 读取单个路由参数。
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
 * 将草稿更新时间格式化为设计稿样式。
 */
function formatDraftUpdatedAt(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const pad = (input: number) => input.toString().padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 将机型名压缩成和首页顶部接近的短标签。
 */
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
 * 我的设计详情页。
 */
export function MyDesignDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ draftId?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const [draft, setDraft] = useState<DiyDraft | null>(null);
  const [duplicateConfirmVisible, setDuplicateConfirmVisible] = useState(false);
  const [duplicateSubmitting, setDuplicateSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const draftId = getSingleParam(params.draftId);
  const isRemoteDraft = Boolean(draftId?.startsWith('remote:'));

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      const hydrateDetail = async () => {
        if (!draftId) {
          router.back();
          return;
        }

        if (draftId.startsWith('remote:')) {
          router.back();
          return;
        }

        const nextDraft = await loadDiyDraft(draftId);

        if (cancelled) {
          return;
        }

        if (!nextDraft) {
          router.back();
          return;
        }

        setDraft(nextDraft);
      };

      void hydrateDetail();

      return () => {
        cancelled = true;
      };
    }, [draftId, router])
  );

  /**
   * 详情页里的弱提醒提示。
   */
  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setToastVisible(false);

    requestAnimationFrame(() => {
      setToastVisible(true);
    });
  }, []);

  /**
   * 复制当前设计详情对应的草稿。
   * 这里保持在详情页原地，仅给出完成提示，避免打断当前浏览。
   */
  const handleDuplicateDraft = useCallback(async () => {
    if (!draftId || duplicateSubmitting) {
      return;
    }

    try {
      setDuplicateSubmitting(true);
      const duplicatedDraft = await duplicateDiyDraft(draftId);

      if (!duplicatedDraft) {
        throw new Error('duplicate failed');
      }

      setDuplicateConfirmVisible(false);
      showToast('已复制设计，可返回“我的设计”查看');
    } catch {
      showToast('复制失败，请稍后重试');
    } finally {
      setDuplicateSubmitting(false);
    }
  }, [draftId, duplicateSubmitting, showToast]);

  useEffect(() => {
    if (!toastVisible) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setToastVisible(false);
    }, 1800);

    return () => clearTimeout(timer);
  }, [toastVisible]);

  const previewSource = useMemo(() => {
    if (draft?.renderedPreviewUri) {
      return { uri: draft.renderedPreviewUri };
    }

    if (draft?.summary.coverPreviewUri) {
      return { uri: draft.summary.coverPreviewUri };
    }

    return DETAIL_PLACEHOLDER_IMAGE;
  }, [draft?.renderedPreviewUri, draft?.summary.coverPreviewUri]);

  const metaText = useMemo(() => {
    if (!draft) {
      return '';
    }

    const craftTextParts = [
      draft.product.effectLabel,
      draft.product.materialVariantLabel ?? draft.product.materialLabel,
    ].filter(Boolean);

    const parts = [
      craftTextParts.length > 0 ? craftTextParts.join(' ') : '未完成设计配置',
      formatDraftUpdatedAt(draft.updatedAt),
    ].filter(Boolean);

    return parts.join('  ');
  }, [draft]);

  if (!draft) {
    return <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View
        style={{
          paddingTop: insets.top + scaleSize(10),
          paddingHorizontal: scaleSize(12),
          paddingBottom: scaleSize(12),
          flexDirection: 'row',
          alignItems: 'center',
        }}>
        <Pressable
          onPress={() => router.back()}
          style={{
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <BackIcon size={scaleSize(24)} />
        </Pressable>
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: '#222222',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(18),
            fontWeight: '500',
          }}>
          我的设计
        </Text>
      </View>

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: scaleSize(32),
        }}>
        <Image
          source={previewSource}
          resizeMode="contain"
          style={{
            width: scaleSize(295),
            height: scaleSize(590),
            alignSelf: 'center',
            marginTop: scaleSize(10),
          }}
        />

        <View
          style={{
            marginTop: scaleSize(8),
            alignItems: 'center',
            gap: scaleSize(10),
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(4) }}>
            <BrandDetailMark brandName={draft.product.brandName} size={scaleSize(12)} />
            <Text
              style={{
                color: '#4B4B4B',
                fontSize: scaleSize(12),
                lineHeight: scaleSize(12),
                fontWeight: '400',
              }}>
              {buildCompactLabel(draft.product.modelName)}
            </Text>
            <Pressable
              hitSlop={8}
            onPress={() => setDuplicateConfirmVisible(true)}
            disabled={isRemoteDraft}
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              opacity: isRemoteDraft ? 0.4 : 1,
            }}>
              <DuplicateIcon size={scaleSize(12)} />
            </Pressable>
          </View>

          <Text
            style={{
              color: '#4B4B4B',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(16),
              fontWeight: '400',
              textAlign: 'center',
            }}>
            {metaText}
          </Text>
        </View>
      </ScrollView>

      <AppToast visible={toastVisible} message={toastMessage} bottomOffset={scaleSize(110)} />

      <ConfirmActionSheet
        visible={duplicateConfirmVisible}
        title="复制设计"
        description="将基于当前设计创建一个新的设计副本，是否继续？"
        cancelLabel="取消"
        confirmLabel="确认复制"
        loading={duplicateSubmitting}
        loadingLabel="复制中..."
        onCancel={() => {
          if (duplicateSubmitting) {
            return;
          }

          setDuplicateConfirmVisible(false);
        }}
        onConfirm={() => {
          void handleDuplicateDraft();
        }}
      />
    </View>
  );
}
