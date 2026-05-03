import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, TextInput, View } from 'react-native';

import {
  MineCard,
  MineCheckCircleIcon,
  MineChevronDownIcon,
  MineChevronUpIcon,
  MineCircleIcon,
  MinePageShell,
  MinePrimaryButton,
} from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { ConfirmDialogModal } from '@/components/ui/confirm-dialog-modal';
import { normalizePhoneNumber, type AccountAddressInput, useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

type AddressFormMode = 'create' | 'edit';

const EMPTY_ADDRESS_FORM: AccountAddressInput = {
  recipientName: '',
  phone: '',
  region: '',
  addressLine: '',
  clipboardText: '',
  isDefault: false,
};

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function parseClipboardAddress(input: string) {
  const normalizedText = input.replace(/\s+/g, ' ').trim();

  if (!normalizedText) {
    return null;
  }

  const phoneMatch = normalizedText.match(/(?:\+?86[-\s]?)?(1\d{10})/);
  const phone = phoneMatch?.[1] ?? '';
  let remainingText = phoneMatch ? normalizedText.replace(phoneMatch[0], ' ').trim() : normalizedText;

  remainingText = remainingText.replace(/[，,；;。]/g, ' ').replace(/\s+/g, ' ').trim();

  const tokens = remainingText.split(' ').filter(Boolean);
  const nameIndex = tokens.findIndex((token) => /^[A-Za-z\u4e00-\u9fa5]{2,4}$/.test(token));
  const recipientName = nameIndex >= 0 ? tokens[nameIndex] : '';

  if (nameIndex >= 0) {
    tokens.splice(nameIndex, 1);
  }

  remainingText = tokens.join(' ').trim();

  let region = '';
  let addressLine = remainingText;
  const firstBoundary = ['区', '县', '旗', '镇', '乡', '街道']
    .map((keyword) => remainingText.indexOf(keyword))
    .filter((index) => index >= 0)
    .sort((left, right) => left - right)[0];

  if (firstBoundary !== undefined && (remainingText.includes('省') || remainingText.includes('市'))) {
    region = remainingText.slice(0, firstBoundary + 1).trim();
    addressLine = remainingText.slice(firstBoundary + 1).trim();
  }

  return {
    recipientName,
    phone,
    region,
    addressLine,
    clipboardText: input,
  };
}

function AddressFieldRow({
  label,
  children,
  isLast = false,
}: {
  label: string;
  children: ReactNode;
  isLast?: boolean;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        minHeight: scaleSize(60),
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: '#F4F4F4',
      }}>
      <Text
        style={{
          width: scaleSize(70),
          color: '#2F2F2F',
          fontSize: scaleSize(15),
          lineHeight: scaleSize(20),
          fontWeight: '600',
        }}>
        {label}
      </Text>

      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

function AddressFormScreen({ mode }: { mode: AddressFormMode }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ addressId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const { profile, loading, addAddress, updateAddress, deleteAddress } = useAccountProfile();
  const [form, setForm] = useState<AccountAddressInput>(EMPTY_ADDRESS_FORM);
  const [clipboardExpanded, setClipboardExpanded] = useState(mode === 'edit');
  const [deleteDialogVisible, setDeleteDialogVisible] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const addressId = pickFirstParam(params.addressId);
  const currentAddress = useMemo(
    () => profile?.addresses.find((address) => address.id === addressId) ?? null,
    [addressId, profile?.addresses]
  );
  const normalizedPhone = normalizePhoneNumber(form.phone);
  const submitDisabled =
    loading ||
    !form.recipientName.trim() ||
    normalizedPhone.length !== 11 ||
    !form.region.trim() ||
    !form.addressLine.trim();

  useEffect(() => {
    if (initialized) {
      return;
    }

    if (mode === 'edit') {
      if (!currentAddress) {
        return;
      }

      setForm({
        recipientName: currentAddress.recipientName,
        phone: currentAddress.phone,
        region: currentAddress.region,
        addressLine: currentAddress.addressLine,
        clipboardText: currentAddress.clipboardText ?? '',
        isDefault: currentAddress.isDefault,
      });
      setClipboardExpanded(Boolean(currentAddress.clipboardText));
      setInitialized(true);
      return;
    }

    if (loading && !profile) {
      return;
    }

    setForm((current) => ({
      ...current,
      isDefault: profile?.addresses.length === 0,
    }));
    setInitialized(true);
  }, [currentAddress, initialized, loading, mode, profile, profile?.addresses.length]);

  const updateField = <Key extends keyof AccountAddressInput>(key: Key, value: AccountAddressInput[Key]) => {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const applyClipboardText = () => {
    const parsed = parseClipboardAddress(form.clipboardText ?? '');

    if (!parsed) {
      return;
    }

    let matchedCount = 0;

    setForm((current) => {
      const next = {
        ...current,
        recipientName: parsed.recipientName || current.recipientName,
        phone: parsed.phone || current.phone,
        region: parsed.region || current.region,
        addressLine: parsed.addressLine || current.addressLine,
        clipboardText: parsed.clipboardText ?? current.clipboardText,
      };

      matchedCount = [parsed.recipientName, parsed.phone, parsed.region, parsed.addressLine].filter(Boolean).length;
      return next;
    });

    if (matchedCount > 0) {
      showToast('已尝试识别贴贴板内容');
    }
  };

  const handleSubmit = async () => {
    if (!form.recipientName.trim()) {
      showToast('请填写收货人姓名');
      return;
    }

    if (normalizedPhone.length !== 11) {
      showToast('请填写正确的手机号');
      return;
    }

    if (!form.region.trim()) {
      showToast('请填写所在地区');
      return;
    }

    if (!form.addressLine.trim()) {
      showToast('请填写详细地址');
      return;
    }

    const payload: AccountAddressInput = {
      ...form,
      phone: normalizedPhone,
      recipientName: form.recipientName.trim(),
      region: form.region.trim(),
      addressLine: form.addressLine.trim(),
      clipboardText: form.clipboardText?.trim() ?? '',
    };

    if (mode === 'edit' && addressId) {
      await updateAddress(addressId, payload);
      router.back();
      return;
    }

    await addAddress(payload);
    router.back();
  };

  const handleDelete = async () => {
    if (!addressId) {
      return;
    }

    await deleteAddress(addressId);
    setDeleteDialogVisible(false);
    router.back();
  };

  return (
    <>
      <MinePageShell
        title={mode === 'edit' ? '编辑收货地址' : '新增收货地址'}
        onBack={() => router.back()}
        rightSlotWidth={mode === 'edit' ? 52 : 36}
        right={
          mode === 'edit' ? (
            <Pressable accessibilityRole="button" onPress={() => setDeleteDialogVisible(true)}>
              <Text
                style={{
                  color: '#666666',
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(20),
                  fontWeight: '500',
                }}>
                删除
              </Text>
            </Pressable>
          ) : null
        }
        footer={
          <MinePrimaryButton
            label={mode === 'edit' ? '确认' : '确认添加'}
            onPress={() => void handleSubmit()}
            disabled={submitDisabled}
          />
        }>
        <MineCard
          style={{
            borderRadius: scaleSize(20),
            paddingHorizontal: scaleSize(18),
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(8),
          }}>
          <AddressFieldRow label="收货人">
            <TextInput
              onChangeText={(value) => updateField('recipientName', value)}
              placeholder="请填写收货人姓名"
              placeholderTextColor="#C5C5C5"
              style={{
                height: scaleSize(58),
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(20),
              }}
              value={form.recipientName}
            />
          </AddressFieldRow>

          <AddressFieldRow label="手机号">
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
              }}>
              <Text
                style={{
                  color: '#777777',
                  fontSize: scaleSize(16),
                  lineHeight: scaleSize(20),
                }}>
                +86
              </Text>
              <MineChevronDownIcon size={scaleSize(14)} />
              <TextInput
                keyboardType="number-pad"
                maxLength={11}
                onChangeText={(value) => updateField('phone', value)}
                placeholder="请填写收货人手机号"
                placeholderTextColor="#C5C5C5"
                style={{
                  flex: 1,
                  height: scaleSize(58),
                  marginLeft: scaleSize(8),
                  color: '#222222',
                  fontSize: scaleSize(16),
                  lineHeight: scaleSize(20),
                }}
                value={form.phone}
              />
            </View>
          </AddressFieldRow>

          <AddressFieldRow label="所在地区">
            <TextInput
              onChangeText={(value) => updateField('region', value)}
              placeholder="省、市、区"
              placeholderTextColor="#C5C5C5"
              style={{
                height: scaleSize(58),
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(20),
              }}
              value={form.region}
            />
          </AddressFieldRow>

          <AddressFieldRow label="详细地址" isLast>
            <TextInput
              onChangeText={(value) => updateField('addressLine', value)}
              placeholder="小区、门牌号"
              placeholderTextColor="#C5C5C5"
              style={{
                height: scaleSize(58),
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(20),
              }}
              value={form.addressLine}
            />
          </AddressFieldRow>

          {clipboardExpanded ? (
            <View
              style={{
                marginTop: scaleSize(12),
                borderRadius: scaleSize(16),
                backgroundColor: '#F7F7F7',
                paddingHorizontal: scaleSize(16),
                paddingVertical: scaleSize(14),
              }}>
              <TextInput
                multiline
                onBlur={applyClipboardText}
                onChangeText={(value) => updateField('clipboardText', value)}
                placeholder="试试粘贴收件人姓名、手机号、收货地址，可快速识别您的收货信息"
                placeholderTextColor="#C5C5C5"
                style={{
                  minHeight: scaleSize(82),
                  color: '#555555',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(20),
                  textAlignVertical: 'top',
                }}
                value={form.clipboardText}
              />
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setClipboardExpanded((current) => !current);
            }}
            style={{
              height: scaleSize(46),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#666666',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
                fontWeight: '500',
              }}>
              地址贴贴板
            </Text>
            {clipboardExpanded ? (
              <MineChevronUpIcon size={scaleSize(16)} />
            ) : (
              <MineChevronDownIcon size={scaleSize(16)} />
            )}
          </Pressable>
        </MineCard>

        <MineCard
          style={{
            marginTop: scaleSize(14),
            borderRadius: scaleSize(20),
            paddingHorizontal: scaleSize(18),
            paddingTop: scaleSize(16),
            paddingBottom: scaleSize(16),
          }}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: form.isDefault }}
            onPress={() => updateField('isDefault', !form.isDefault)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: '#333333',
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(21),
                  fontWeight: '500',
                }}>
                设为默认地址
              </Text>

              <Text
                style={{
                  marginTop: scaleSize(6),
                  color: '#B0B0B0',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                }}>
                提醒：下单时会优先使用该地址
              </Text>
            </View>

            {form.isDefault ? (
              <MineCheckCircleIcon size={scaleSize(22)} />
            ) : (
              <MineCircleIcon size={scaleSize(22)} />
            )}
          </Pressable>
        </MineCard>

        {mode === 'edit' && !currentAddress && !loading ? (
          <MineCard
            style={{
              marginTop: scaleSize(14),
              paddingTop: scaleSize(20),
              paddingBottom: scaleSize(20),
              alignItems: 'center',
            }}>
            <Text
              style={{
                color: '#999999',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(20),
              }}>
              当前地址不存在或已被删除
            </Text>
          </MineCard>
        ) : null}
      </MinePageShell>

      <ConfirmDialogModal
        visible={deleteDialogVisible}
        title="删除收货地址？"
        message="删除后当前地址信息将不可恢复，确认继续吗？"
        cancelLabel="我再想想"
        confirmLabel="确认删除"
        onCancel={() => setDeleteDialogVisible(false)}
        onConfirm={() => void handleDelete()}
        loading={loading}
        loadingLabel="删除中..."
      />

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}

/**
 * 新增地址页。
 */
export function AddAddressScreen() {
  return <AddressFormScreen mode="create" />;
}

/**
 * 编辑地址页。
 */
export function EditAddressScreen() {
  return <AddressFormScreen mode="edit" />;
}
