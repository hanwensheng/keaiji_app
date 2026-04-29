import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';

const KEYPAD_ROWS = [
  [
    { key: '1', label: '1' },
    { key: '2', label: '2', subLabel: 'ABC' },
    { key: '3', label: '3', subLabel: 'DEF' },
  ],
  [
    { key: '4', label: '4', subLabel: 'GHI' },
    { key: '5', label: '5', subLabel: 'JKL' },
    { key: '6', label: '6', subLabel: 'MNO' },
  ],
  [
    { key: '7', label: '7', subLabel: 'PQRS' },
    { key: '8', label: '8', subLabel: 'TUV' },
    { key: '9', label: '9', subLabel: 'WXYZ' },
  ],
  [
    { key: 'placeholder-left', label: '' },
    { key: '0', label: '0' },
    { key: 'delete', label: '⌫' },
  ],
];

/**
 * 登录验证码页。
 */
export function LoginCodeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ phone?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { loading, loginBySmsCode } = useAccountProfile();
  const [code, setCode] = useState('1111');
  const [error, setError] = useState('');
  const rawPhone = Array.isArray(params.phone) ? params.phone[0] : params.phone;
  const phone = normalizePhoneNumber(rawPhone ?? '13700000202');

  useEffect(() => {
    void loginBySmsCode(phone, '1111')
      .then(() => {
        router.replace('/mine');
      })
      .catch((nextError) => {
        setError(nextError instanceof Error ? nextError.message : '验证码错误，请重新输入');
        setCode('');
      });
  }, [loginBySmsCode, phone, router]);

  const handleKeyPress = (key: string) => {
    if (loading) {
      return;
    }

    if (key === 'placeholder-left') {
      return;
    }

    if (key === 'delete') {
      setError('');
      setCode((current) => current.slice(0, -1));
      return;
    }

    if (code.length >= 4) {
      return;
    }

    const nextCode = `${code}${key}`;
    setError('');
    setCode(nextCode);

    if (nextCode.length !== 4) {
      return;
    }

    void loginBySmsCode(phone, nextCode)
      .then(() => {
        router.replace('/mine');
      })
      .catch((nextError) => {
        setError(nextError instanceof Error ? nextError.message : '验证码错误，请重新输入');
        setCode('');
      });
  };

  return (
    <MinePageShell
      title=""
      onBack={() => router.back()}
      scrollable={false}
      backgroundColor="#FFFFFF"
      headerVariant="minimal"
      bodyPaddingTop={0}>
      <View style={{ flex: 1, paddingTop: scaleSize(54) }}>
        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(24),
            lineHeight: scaleSize(32),
            fontWeight: '700',
            textAlign: 'center',
          }}>
          请输入验证码
        </Text>

        <View
          style={{
            marginTop: scaleSize(98),
            flexDirection: 'row',
            justifyContent: 'space-between',
          }}>
          {new Array(4).fill(null).map((_, index) => {
            const value = code[index];

            return (
              <View
                key={index}
                style={{
                  width: scaleSize(70),
                  height: scaleSize(64),
                  borderRadius: scaleSize(16),
                  backgroundColor: '#F5F5F5',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(28),
                    lineHeight: scaleSize(34),
                    fontWeight: '700',
                  }}>
                  {value ?? ''}
                </Text>
              </View>
            );
          })}
        </View>

        <Text
          style={{
            minHeight: scaleSize(22),
            marginTop: scaleSize(18),
            color: error ? '#E5484D' : loading ? '#8E8E93' : 'transparent',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(18),
            textAlign: 'center',
          }}>
          {error || (loading ? '验证中...' : ' ')}
        </Text>

        <View
          style={{
            marginTop: 'auto',
            marginLeft: scaleSize(-20),
            marginRight: scaleSize(-20),
            backgroundColor: '#D8DBE2',
            paddingHorizontal: scaleSize(6),
            paddingTop: scaleSize(10),
            paddingBottom: scaleSize(18),
          }}>
          {KEYPAD_ROWS.map((row, rowIndex) => (
            <View
              key={rowIndex}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: rowIndex === KEYPAD_ROWS.length - 1 ? 0 : scaleSize(6),
              }}>
              {row.map((item) => {
                const disabled = item.key === 'placeholder-left';

                return (
                  <Pressable
                    key={item.key}
                    disabled={disabled}
                    onPress={() => handleKeyPress(item.key)}
                    style={{
                      width: scaleSize(111),
                      height: scaleSize(40),
                      borderRadius: scaleSize(6),
                      backgroundColor: disabled ? 'transparent' : '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Text
                      style={{
                        color: '#222222',
                        fontSize: item.key === 'delete' ? scaleSize(18) : scaleSize(24),
                        lineHeight: item.key === 'delete' ? scaleSize(22) : scaleSize(28),
                        fontWeight: item.key === 'delete' ? '500' : '400',
                      }}>
                      {item.label}
                    </Text>

                    {item.subLabel ? (
                      <Text
                        style={{
                          marginTop: scaleSize(-2),
                          color: '#5F5F5F',
                          fontSize: scaleSize(8),
                          lineHeight: scaleSize(10),
                          fontWeight: '500',
                        }}>
                        {item.subLabel}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </MinePageShell>
  );
}
