import { useEffect, useRef, useState } from 'react';
import { type Href, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MineCard, MineCheckbox, MinePageShell, MinePrimaryButton } from '@/components/mine';
import { ConfirmDialogModal } from '@/components/ui/confirm-dialog-modal';
import { useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const ACCOUNT_DELETION_AGREEMENT_ROUTE = '/account-deletion-agreement' as Href;

/**
 * 账号注销页。
 */
export function AccountDeletionScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, requestAccountDeletion, cancelAccountDeletion, loading } = useAccountProfile();
  const { showToast } = useTransientToast();
  const [agreed, setAgreed] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const accountDeletionActionInFlightRef = useRef(false);

  useEffect(() => {
    if (!confirmVisible) {
      setCountdown(60);
      return;
    }

    setCountdown(60);
    const timer = setInterval(() => {
      setCountdown((current) => {
        if (current <= 1) {
          clearInterval(timer);
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [confirmVisible]);

  const deletionRequested = profile?.deletionRequested ?? false;

  const handleAccountDeletion = async () => {
    if (accountDeletionActionInFlightRef.current) {
      return;
    }

    accountDeletionActionInFlightRef.current = true;

    try {
      if (deletionRequested) {
        await cancelAccountDeletion();
        showToast('已取消注销申请');
      } else {
        await requestAccountDeletion();
        showToast('注销申请已提交');
      }
      setConfirmVisible(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败，请稍后重试');
    } finally {
      accountDeletionActionInFlightRef.current = false;
    }
  };

  return (
    <>
      <MinePageShell
        title="账号注销"
        onBack={() => router.back()}
        footerBottomMinimum={30}
        footer={
          <View>
            <MinePrimaryButton
              label={deletionRequested ? '取消注销' : '确认注销'}
              onPress={() => setConfirmVisible(true)}
              disabled={!deletionRequested && !agreed}
            />

            {!deletionRequested ? (
              <View
                style={{
                  marginTop: scaleSize(16),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <MineCheckbox checked={agreed} onPress={() => setAgreed((current) => !current)} />
                <Text
                  style={{
                    marginLeft: scaleSize(10),
                    color: '#A4A4A4',
                    fontSize: scaleSize(13),
                  }}>
                  同意并阅读
                </Text>
                <Pressable onPress={() => router.push(ACCOUNT_DELETION_AGREEMENT_ROUTE)}>
                  <Text
                    style={{
                      marginLeft: scaleSize(4),
                      color: '#666666',
                      fontSize: scaleSize(13),
                      fontWeight: '600',
                    }}>
                    《账号注销协议》
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }>
        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(14),
            fontWeight: '600',
            marginBottom: scaleSize(18),
          }}>
          {deletionRequested ? '已提交注销申请，可在生效前取消：' : '注销账号将包含以下信息，请仔细确认：'}
        </Text>

        <MineCard
          style={{
            paddingTop: scaleSize(18),
            paddingBottom: scaleSize(18),
            gap: scaleSize(24),
          }}>
          <View>
            <Text
              style={{
                color: '#555555',
                fontSize: scaleSize(13),
                fontWeight: '600',
              }}>
              账号生成的数据
            </Text>
            <Text
              style={{
                marginTop: scaleSize(8),
                color: '#A0A0A0',
                fontSize: scaleSize(13),
              }}>
              在壳爱记中设计的所有作品等创意资产
            </Text>
          </View>

          <View>
            <Text
              style={{
                color: '#555555',
                fontSize: scaleSize(13),
                fontWeight: '600',
              }}>
              账号的基础数据
            </Text>
            <Text
              style={{
                marginTop: scaleSize(8),
                color: '#A0A0A0',
                fontSize: scaleSize(13),
              }}>
              壳爱记的头像、用户昵称等
            </Text>
          </View>

          <View>
            <Text
              style={{
                color: '#555555',
                fontSize: scaleSize(13),
                fontWeight: '600',
              }}>
              账号的相关权益
            </Text>
            <Text
              style={{
                marginTop: scaleSize(8),
                color: '#A0A0A0',
                fontSize: scaleSize(13),
              }}>
              当前账号所属壳爱记的优惠券、会员身份等，剩余权益不支持退款与折现
            </Text>
          </View>
        </MineCard>
      </MinePageShell>

      <ConfirmDialogModal
        visible={confirmVisible}
        title={deletionRequested ? '确认取消注销申请？' : '注销后账号将无法找回！'}
        message=""
        cancelLabel="取消"
        confirmLabel={
          deletionRequested ? '确定取消' : countdown > 0 ? `${countdown}s 确定注销` : '确定注销'
        }
        onCancel={() => setConfirmVisible(false)}
        onConfirm={() => void handleAccountDeletion()}
        loading={loading}
        loadingLabel={deletionRequested ? '取消中...' : '注销中...'}
        dismissible={!loading}
        confirmDisabled={!deletionRequested && countdown > 0}
      />
    </>
  );
}
