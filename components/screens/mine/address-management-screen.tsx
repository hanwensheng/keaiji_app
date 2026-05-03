import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MineCard, MineCheckCircleIcon, MineCircleIcon, MineEditIcon, MinePageShell, MinePrimaryButton } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { maskPhoneNumber, useAccountProfile } from '@/features/account';
import { updateOrderAddress } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 地址管理页。
 */
export function AddressManagementScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string | string[]; orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { profile, setDefaultAddress } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const selectionMode = (Array.isArray(params.mode) ? params.mode[0] : params.mode) === 'select';
  const targetOrderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;

  const handleSetDefault = async (addressId: string) => {
    const targetAddress = profile?.addresses.find((address) => address.id === addressId);
    await setDefaultAddress(addressId);

    if (selectionMode && targetOrderId && targetAddress) {
      await updateOrderAddress(targetOrderId, {
        id: targetAddress.id,
        recipientName: targetAddress.recipientName,
        phone: targetAddress.phone,
        region: targetAddress.region,
        addressLine: targetAddress.addressLine,
        isDefault: true,
      });
    }

    if (selectionMode) {
      router.back();
      return;
    }

    showToast('已切换默认收货地址');
  };

  return (
    <>
      <MinePageShell
        title="收货地址"
        onBack={() => router.back()}
        footer={<MinePrimaryButton label="新增收货地址" onPress={() => router.push('/mine-address-create')} />}>
        {profile?.addresses.map((address) => (
          <MineCard
            key={address.id}
            style={{
              marginBottom: scaleSize(14),
              borderRadius: scaleSize(20),
              paddingHorizontal: scaleSize(18),
              paddingTop: scaleSize(16),
              paddingBottom: scaleSize(16),
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {selectionMode ? (
                <View style={{ marginRight: scaleSize(10) }}>
                  {address.isDefault ? (
                    <MineCheckCircleIcon size={scaleSize(22)} />
                  ) : (
                    <MineCircleIcon size={scaleSize(22)} color="#D7D7D7" />
                  )}
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSetDefault(address.id)}
                style={{ flex: 1, paddingRight: scaleSize(12) }}>
                <Text
                  style={{
                    color: '#2C2C2C',
                    fontSize: scaleSize(16),
                    lineHeight: scaleSize(23),
                    fontWeight: '600',
                  }}>
                  {address.region}
                  {address.addressLine}
                </Text>

                <View
                  style={{
                    marginTop: scaleSize(12),
                    flexDirection: 'row',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}>
                  <Text
                    style={{
                      color: '#4E4E4E',
                      fontSize: scaleSize(14),
                      lineHeight: scaleSize(20),
                    }}>
                    {address.recipientName} {maskPhoneNumber(address.phone)}
                  </Text>

                  {address.isDefault ? (
                    <View
                      style={{
                        marginLeft: scaleSize(8),
                        paddingHorizontal: scaleSize(8),
                        height: scaleSize(20),
                        borderRadius: 999,
                        backgroundColor: '#F3F3F3',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Text
                        style={{
                          color: '#222222',
                          fontSize: scaleSize(10),
                          lineHeight: scaleSize(12),
                          fontWeight: '500',
                        }}>
                          默认
                        </Text>
                      </View>
                    ) : null}

                  {selectionMode && !address.isDefault ? (
                    <Text
                      style={{
                        marginLeft: scaleSize(8),
                        color: '#A0A0A0',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(16),
                      }}>
                      点击选择
                    </Text>
                  ) : null}
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/mine-address-edit?addressId=${address.id}`)}
                style={{
                  width: scaleSize(28),
                  height: scaleSize(28),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <MineEditIcon size={scaleSize(18)} />
              </Pressable>
            </View>
          </MineCard>
        ))}

        {!profile?.addresses.length ? (
          <MineCard
            style={{
              paddingTop: scaleSize(24),
              paddingBottom: scaleSize(24),
              borderRadius: scaleSize(20),
              alignItems: 'center',
            }}>
            <Text
              style={{
                color: '#A0A0A0',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(20),
              }}>
              还没有收货地址，先新增一个吧
            </Text>
          </MineCard>
        ) : null}
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
