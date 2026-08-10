import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { MineCard, MineListRow, MinePageShell, MineSectionTitle, MineWechatIcon } from '@/components/mine';
import { canBindWechatPhone, maskPhoneNumber, useAccountProfile } from '@/features/account';
import { requestWechatLoginCode } from '@/features/wechat';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 账号安全页。
 */
export function AccountSecurityScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, setWechatBound } = useAccountProfile();
  const { showToast } = useTransientToast();
  const canEnterPhoneBinding = canBindWechatPhone(profile) && Boolean(profile?.wechatOpenId);
  const compactRowProps = {
    minHeight: 52,
    titleFontSize: 12,
    rightFontSize: 12,
    chevronSize: 13,
    contentPaddingVertical: 12,
    titleFontWeight: '400' as const,
  };

  const handleWechatPress = async () => {
    const nextValue = !profile?.wechatBound;

    try {
      if (nextValue) {
        const authPayload = await requestWechatLoginCode();
        await setWechatBound(true, authPayload);
        showToast('已绑定微信');
        return;
      }

      await setWechatBound(false);
      showToast('已解除微信绑定');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '微信绑定失败，请稍后重试');
    }
  };

  return (
    <>
      <MinePageShell title="账号安全" onBack={() => router.back()}>
        <MineSectionTitle fontSize={13} marginBottom={10}>账号信息</MineSectionTitle>
        <MineCard>
          <MineListRow
            title={canEnterPhoneBinding ? '绑定手机号' : '手机号'}
            rightText={profile?.phone ? maskPhoneNumber(profile.phone) : '未绑定'}
            onPress={
              canEnterPhoneBinding
                ? () =>
                    router.push({
                      pathname: '/mine-phone-login',
                      params: {
                        mode: 'wechat-bind',
                        openId: profile?.wechatOpenId ?? '',
                        returnTo: '/mine-account-security',
                      },
                    })
                : undefined
            }
            showChevron={canEnterPhoneBinding}
            {...compactRowProps}
          />
          <MineListRow
            title="永久注销手机号"
            onPress={() => router.push('/mine-account-deletion')}
            isLast
            {...compactRowProps}
          />
        </MineCard>

        <View style={{ marginTop: scaleSize(16) }}>
          <MineSectionTitle fontSize={13} marginBottom={10}>第三方账号绑定</MineSectionTitle>
        </View>
        <MineCard
          style={{
            marginTop: scaleSize(12),
          }}>
          <MineListRow
            title="微信"
            icon={<MineWechatIcon size={scaleSize(18)} />}
            rightText={profile?.wechatBound ? '已绑定' : '未绑定'}
            onPress={() => void handleWechatPress()}
            isLast
            {...compactRowProps}
          />
        </MineCard>
      </MinePageShell>
    </>
  );
}
