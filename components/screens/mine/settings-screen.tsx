import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import * as Application from 'expo-application';
import { Alert, Linking, Platform } from 'react-native';

import {
  ContactServiceSheet,
  MineCard,
  MineListRow,
  MinePageShell,
  MineSecondaryButton,
  MineSwitch,
} from '@/components/mine';
import { useAccountProfile } from '@/features/account';
import { getCurrentAppVersionDisplay } from '@/features/app-version';
import {
  DEFAULT_SERVICE_EMAIL,
  DEFAULT_SERVICE_PHONE,
  loadGeneralSetting,
  type GeneralSetting,
} from '@/features/general-setting';
import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 设置页。
 */
export function SettingsScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, logout, setPersonalizedRecommendationEnabled } = useAccountProfile();
  const [generalSetting, setGeneralSetting] = useState<GeneralSetting | null>(null);
  const [contactSheetVisible, setContactSheetVisible] = useState(false);
  const versionLabel = `v${getCurrentAppVersionDisplay()}`;
  const compactRowProps = {
    minHeight: 52,
    titleFontSize: 12,
    rightFontSize: 12,
    chevronSize: 13,
    contentPaddingVertical: 12,
    titleFontWeight: '400' as const,
  };

  useEffect(() => {
    let cancelled = false;

    const hydrateGeneralSetting = async () => {
      try {
        const nextSetting = await loadGeneralSetting();

        if (!cancelled) {
          setGeneralSetting(nextSetting);
        }
      } catch {
        if (!cancelled) {
          setGeneralSetting(null);
        }
      }
    };

    void hydrateGeneralSetting();

    return () => {
      cancelled = true;
    };
  }, []);

  const openNotificationSettings = async () => {
    try {
      if (Platform.OS === 'android' && Application.applicationId) {
        await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
          {
            key: 'android.provider.extra.APP_PACKAGE',
            value: Application.applicationId,
          },
        ]);
        return;
      }

      await Linking.openSettings();
    } catch {
      Alert.alert('提示', '暂时无法打开系统设置，请在系统设置中手动调整通知权限。');
    }
  };

  return (
    <MinePageShell
      title="设置"
      onBack={() => router.back()}
      footerBottomMinimum={30}
      footer={
        <MineSecondaryButton
          label="退出登录"
          onPress={async () => {
            await logout();
            router.dismissAll();
            router.replace('/home');
          }}
          style={{
            width: scaleSize(154),
            alignSelf: 'center',
          }}
          labelStyle={{
            fontWeight: '400',
            color:'black'
          }}
        />
      }>
      <MineCard>
        <MineListRow
          title="账号安全"
          onPress={() => router.push('/mine-account-security')}
          isLast
          {...compactRowProps}
        />
      </MineCard>

      <MineCard
        style={{
          marginTop: scaleSize(12),
        }}>
        <MineListRow
          title="新消息通知与推送管理"
          onPress={() => {
            void openNotificationSettings();
          }}
          {...compactRowProps}
        />
        <MineListRow
          title="个性化推荐"
          rightSlot={
            <MineSwitch
              compact
              value={Boolean(profile?.personalizedRecommendationEnabled)}
              onValueChange={setPersonalizedRecommendationEnabled}
            />
          }
          showChevron={false}
          {...compactRowProps}
        />
        <MineListRow
          title="系统授权管理"
          onPress={() => router.push('/mine-system-permissions')}
          isLast
          {...compactRowProps}
        />
      </MineCard>

      <MineCard
        style={{
          marginTop: scaleSize(12),
        }}>
        <MineListRow
          title="关于我们"
          rightText={versionLabel}
          onPress={() => router.push('/mine-about')}
          {...compactRowProps}
        />
        <MineListRow title="常见问题" onPress={() => router.push('/mine-faq')} {...compactRowProps} />
        <MineListRow title="帮助与反馈" isLast onPress={() => router.push('/mine-help-feedback')} {...compactRowProps} />
        {/* <MineListRow
          title="客服热线"
          rightText={generalSetting?.servicePhone ?? DEFAULT_SERVICE_PHONE}
          onPress={() => setContactSheetVisible(true)}
          isLast
          {...compactRowProps}
        /> */}
      </MineCard>

      <ContactServiceSheet
        visible={contactSheetVisible}
        servicePhone={generalSetting?.servicePhone ?? DEFAULT_SERVICE_PHONE}
        serviceEmail={DEFAULT_SERVICE_EMAIL}
        onClose={() => setContactSheetVisible(false)}
      />
    </MinePageShell>
  );
}
