import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';

import { MinePageShell, MINE_LOGO_SOURCE } from '@/components/mine';
import { ConfirmDialogModal } from '@/components/ui/confirm-dialog-modal';
import { clearAllAppCaches, triggerAppReset } from '@/features/app-cache';
import { checkAppVersion, getCurrentAppVersionDisplay } from '@/features/app-version';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 关于我们页。
 */
export function AboutScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { showToast } = useTransientToast();
  const footerBottomPadding = useBottomSafeSpacing({ minimum: scaleSize(24) });
  const version = getCurrentAppVersionDisplay();
  const [hiddenTapCount, setHiddenTapCount] = useState(0);
  const [cacheDialogVisible, setCacheDialogVisible] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [versionUpdateDialogVisible, setVersionUpdateDialogVisible] = useState(false);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [latestVersionTitle, setLatestVersionTitle] = useState('');
  const [latestVersionContent, setLatestVersionContent] = useState('');
  const [latestVersionDownloadUrl, setLatestVersionDownloadUrl] = useState<string | null>(null);
  const hiddenTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (hiddenTapTimerRef.current) {
        clearTimeout(hiddenTapTimerRef.current);
      }
    };
  }, []);

  const handleHiddenClearEntry = () => {
    if (hiddenTapTimerRef.current) {
      clearTimeout(hiddenTapTimerRef.current);
    }

    const nextTapCount = hiddenTapCount + 1;

    if (nextTapCount >= 7) {
      setHiddenTapCount(0);
      setCacheDialogVisible(true);
      hiddenTapTimerRef.current = null;
      return;
    }

    setHiddenTapCount(nextTapCount);
    hiddenTapTimerRef.current = setTimeout(() => {
      setHiddenTapCount(0);
      hiddenTapTimerRef.current = null;
    }, 1200);
  };

  const handleClearAllCaches = async () => {
    try {
      setClearingCache(true);
      await clearAllAppCaches();
      setCacheDialogVisible(false);
      triggerAppReset();
      router.replace('/');
    } finally {
      setClearingCache(false);
    }
  };

  const handleCheckVersion = async () => {
    try {
      setCheckingUpdate(true);
      const result = await checkAppVersion();

      if (!result.hasUpdate) {
        showToast('当前已经是最新版本');
        return;
      }

      setLatestVersion(result.latestVersion ?? null);
      setLatestVersionTitle(result.title ?? '发现新版本');
      setLatestVersionContent(result.content ?? '检测到新版本，是否立即升级？');
      setLatestVersionDownloadUrl(result.downloadUrl ?? null);
      setVersionUpdateDialogVisible(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '检查更新失败，请稍后重试。');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleConfirmVersionUpdate = async () => {
    const targetUrl = latestVersionDownloadUrl?.trim();

    if (!targetUrl) {
      showToast('暂未获取到下载地址，请稍后重试。');
      setVersionUpdateDialogVisible(false);
      return;
    }

    try {
      await Linking.openURL(targetUrl);
    } catch {
      showToast('打开下载链接失败，请稍后重试。');
    } finally {
      setVersionUpdateDialogVisible(false);
    }
  };

  return (
    <>
      <MinePageShell
        title="关于我们"
        onBack={() => router.back()}
        scrollable={false}
        backgroundColor="#FFFFFF"
        bodyPaddingHorizontal={0}
        bodyPaddingTop={0}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            paddingTop: scaleSize(76),
          }}>
          <Image
            source={MINE_LOGO_SOURCE}
            style={{
              width: scaleSize(86),
              height: scaleSize(86),
              borderRadius: scaleSize(26),
            }}
            resizeMode="contain"
          />

          <Text
            style={{
              marginTop: scaleSize(20),
              color: '#222222',
              fontSize: scaleSize(22),
              lineHeight: scaleSize(28),
              fontWeight: '500',
            }}>
            壳爱记
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={handleHiddenClearEntry}
            style={{
              marginTop: scaleSize(5),
              paddingHorizontal: scaleSize(8),
              paddingVertical: scaleSize(4),
            }}>
            <Text
              style={{
                color: '#666666',
                fontSize: scaleSize(13),
                lineHeight: scaleSize(18),
              }}>
              v{version}
            </Text>
          </Pressable>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(56),
              gap: scaleSize(16),
              alignItems: 'center',
            }}>
            <Pressable
              accessibilityRole="button"
              disabled={checkingUpdate}
              onPress={() => {
                void handleCheckVersion();
              }}
              style={{
                width: scaleSize(248),
                height: scaleSize(48),
                borderRadius: scaleSize(24),
                backgroundColor: '#222222',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: checkingUpdate ? 0.7 : 1,
              }}>
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(20),
                  fontWeight: '600',
                }}>
                {checkingUpdate ? '检查中...' : '检查更新'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/mine-help-feedback')}
              style={{
                width: scaleSize(248),
                height: scaleSize(46),
                borderRadius: scaleSize(23),
                borderWidth: 1,
                borderColor: '#E3E3E3',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#999999',
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(20),
                  fontWeight: '500',
                }}>
                吐个槽
              </Text>
            </Pressable>
          </View>

          <View
            style={{
              marginTop: 'auto',
              paddingBottom: footerBottomPadding,
              alignItems: 'center',
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Pressable onPress={() => router.push('/service-agreement')}>
                <Text
                  style={{
                    color: '#8A8A8A',
                    fontSize: scaleSize(12),
                    lineHeight: scaleSize(17),
                  }}>
                  用户协议
                </Text>
              </Pressable>
              <Text style={{ marginHorizontal: scaleSize(10), color: '#C8C8C8', fontSize: scaleSize(12) }}>|</Text>
              <Pressable onPress={() => router.push('/privacy-policy')}>
                <Text
                  style={{
                    color: '#8A8A8A',
                    fontSize: scaleSize(12),
                    lineHeight: scaleSize(17),
                  }}>
                  隐私政策
                </Text>
              </Pressable>
              <Text style={{ marginHorizontal: scaleSize(10), color: '#C8C8C8', fontSize: scaleSize(12) }}>|</Text>
              <Text
                style={{
                  color: '#8A8A8A',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                }}>
                B2-20090059-1624A
              </Text>
            </View>

            <Text
              style={{
                marginTop: scaleSize(10),
                color: '#B0B0B0',
                fontSize: scaleSize(11),
                lineHeight: scaleSize(16),
                textAlign: 'center',
              }}>
              Copyright @2018 - 2026 KeAiJi Inc.{'\n'}All Rights Reserved.
            </Text>
          </View>
        </View>
      </MinePageShell>

      <ConfirmDialogModal
        visible={cacheDialogVisible}
        title="恢复首次进入状态？"
        message="这会清空本地缓存、草稿、订单、账号原型数据，并回到首次进入时的页面状态。"
        cancelLabel="取消"
        confirmLabel="立即恢复"
        onCancel={() => setCacheDialogVisible(false)}
        onConfirm={() => void handleClearAllCaches()}
        loading={clearingCache}
        loadingLabel="恢复中..."
      />
      <ConfirmDialogModal
        visible={versionUpdateDialogVisible}
        title={latestVersionTitle || '发现新版本'}
        message={`${latestVersionContent || '检测到新版本，是否立即升级？'}${
          latestVersion ? `\n\n最新版本：v.${latestVersion}` : ''
        }`}
        cancelLabel="稍后再说"
        confirmLabel="立即升级"
        onCancel={() => setVersionUpdateDialogVisible(false)}
        onConfirm={() => {
          void handleConfirmVersionUpdate();
        }}
      />
    </>
  );
}
