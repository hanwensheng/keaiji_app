import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MineCard, MinePageShell } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 已获得服务津贴页。
 */
export function ServiceAllowanceScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const allowance = profile?.inviteProgram.withdrawableAllowance ?? 0;

  return (
    <>
      <MinePageShell
        title="已获得服务津贴"
        onBack={() => router.back()}
        scrollable={false}
        bodyPaddingTop={scaleSize(14)}>
        <MineCard
          style={{
            paddingTop: scaleSize(22),
            paddingBottom: scaleSize(24),
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text
                style={{
                  color: '#8B8B8B',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(20),
                }}>
                我的收入
              </Text>

              <Text
                style={{
                  marginTop: scaleSize(14),
                  color: '#222222',
                  fontSize: scaleSize(20),
                  lineHeight: scaleSize(28),
                  fontWeight: '700',
                }}>
                ¥ {allowance.toFixed(2)}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => showToast('提现链路原型暂未接入')}
              style={{
                minWidth: scaleSize(112),
                height: scaleSize(44),
                borderRadius: 999,
                backgroundColor: '#222222',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: scaleSize(22),
              }}>
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(16),
                  lineHeight: scaleSize(20),
                  fontWeight: '600',
                }}>
                立即提现
              </Text>
            </Pressable>
          </View>
        </MineCard>
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
