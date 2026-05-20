import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MineCard, MinePageShell } from '@/components/mine';
import { AlignedTextInput } from '@/components/ui/aligned-text-input';
import { normalizeInviteCode, useAccountProfile, type AccountInviteRecord } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

function InviteAvatar({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#F2F2F4',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <View
        style={{
          width: size * 0.34,
          height: size * 0.34,
          borderRadius: size * 0.17,
          backgroundColor: '#D8D8DD',
        }}
      />
      <View
        style={{
          marginTop: size * 0.06,
          width: size * 0.58,
          height: size * 0.28,
          borderTopLeftRadius: size * 0.32,
          borderTopRightRadius: size * 0.32,
          backgroundColor: '#D8D8DD',
        }}
      />
    </View>
  );
}

function InviteRecordAction({
  record,
  onClaim,
}: {
  record: AccountInviteRecord;
  onClaim: () => void;
}) {
  const { scaleSize } = useDesignScale();

  if (record.status === 'claimable') {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onClaim}
        style={{
          minWidth: scaleSize(72),
          height: scaleSize(32),
          borderRadius: 999,
          backgroundColor: '#222222',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: scaleSize(12),
        }}>
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(18),
            fontWeight: '600',
          }}>
          点击领取
        </Text>
      </Pressable>
    );
  }

  return (
    <Text
      style={{
        color: record.status === 'claimed' ? '#222222' : '#8F8F8F',
        fontSize: scaleSize(15),
        lineHeight: scaleSize(20),
        fontWeight: record.status === 'claimed' ? '500' : '400',
      }}>
      {record.status === 'claimed' ? '已领取' : '未下单'}
    </Text>
  );
}

/**
 * 邀请好友页。
 */
export function InviteFriendsScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, submitInviteCode, claimInviteAllowance } = useAccountProfile();
  const { showToast } = useTransientToast();
  const inviteProgram = profile?.inviteProgram;
  const [friendInviteCode, setFriendInviteCode] = useState(inviteProgram?.submittedInviteCode ?? '');

  useEffect(() => {
    setFriendInviteCode(inviteProgram?.submittedInviteCode ?? '');
  }, [inviteProgram?.submittedInviteCode]);

  const normalizedInviteCode = normalizeInviteCode(friendInviteCode);

  const handleSubmitInviteCode = async () => {
    if (!normalizedInviteCode) {
      showToast('请输入朋友邀请码');
      return;
    }

    await submitInviteCode(normalizedInviteCode);
    showToast('朋友邀请码已提交');
  };

  const handleClaimAllowance = async (recordId: string) => {
    await claimInviteAllowance(recordId);
    showToast('服务津贴已领取');
  };

  return (
    <>
      <MinePageShell title="" onBack={() => router.back()} bodyPaddingTop={18}>
        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(20),
            lineHeight: scaleSize(28),
            fontWeight: '700',
          }}>
          邀请好友拿津贴
        </Text>

        <Text
          style={{
            marginTop: scaleSize(27),
            color: '#222222',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(25),
            fontWeight: '700',
          }}>
          邀请须知
        </Text>

        <Text
          style={{
            marginTop: scaleSize(12),
            color: '#777777',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(22),
          }}>
          每个被邀请用户完成首单后(确认收货)，奖励邀请者和被邀请者同时获得30元服务津贴，每日上限300元
        </Text>

        <Text
          style={{
            marginTop: scaleSize(10),
            color: '#777777',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(22),
          }}>
          对于存在非正常邀请行为的用户，平台将扣除其相应奖励，情节严重者，平台将取消其邀请资格
        </Text>

        <Text
          style={{
            marginTop: scaleSize(28),
            color: '#222222',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(25),
            fontWeight: '700',
          }}>
          邀请码
        </Text>

        <MineCard
          style={{
            marginTop: scaleSize(14),
            paddingTop: scaleSize(18),
            paddingBottom: scaleSize(16),
          }}>
          <Text
            style={{
              color: '#8C8C8C',
              fontSize: scaleSize(13),
              lineHeight: scaleSize(18),
            }}>
            我的邀请码：
          </Text>

          <View
            style={{
              marginTop: scaleSize(14),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(24),
                lineHeight: scaleSize(32),
                fontWeight: '700',
              }}>
              {inviteProgram?.inviteCode ?? '--'}
            </Text>

            <Pressable
              accessibilityRole="button"
              onPress={() => showToast('暂无可复制的邀请码')}
              style={{
                minWidth: scaleSize(50),
                height: scaleSize(30),
                borderRadius: 999,
                borderWidth: 1,
                borderColor: '#222222',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: scaleSize(14),
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(17),
                  fontWeight: '500',
                }}>
                复制
              </Text>
            </Pressable>
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: '#EFEFEF',
              marginTop: scaleSize(18),
              marginBottom: scaleSize(16),
            }}
          />

          <Text
            style={{
              color: '#8C8C8C',
              fontSize: scaleSize(13),
              lineHeight: scaleSize(18),
            }}>
            朋友邀请码：
          </Text>

          <View
            style={{
              marginTop: scaleSize(12),
              flexDirection: 'row',
              alignItems: 'center',
              gap: scaleSize(12),
            }}>
            <View
              style={{
                flex: 1,
                borderRadius: scaleSize(10),
                backgroundColor: '#F5F5F7',
                paddingHorizontal: scaleSize(14),
              }}>
              <AlignedTextInput
                value={friendInviteCode}
                onChangeText={setFriendInviteCode}
                autoCapitalize="characters"
                placeholder="请输入邀请码"
                placeholderTextColor="#B8B8B8"
                style={{
                  height: scaleSize(40),
                  color: '#222222',
                  fontSize: scaleSize(15),
                }}
                lineHeight={20}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={!normalizedInviteCode}
              onPress={() => void handleSubmitInviteCode()}
              style={{
                width: scaleSize(58),
                height: scaleSize(36),
                borderRadius: 999,
                backgroundColor: normalizedInviteCode ? '#222222' : '#BEBEBE',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(18),
                  fontWeight: '600',
                }}>
                确认
              </Text>
            </Pressable>
          </View>
        </MineCard>

        <Text
          style={{
            marginTop: scaleSize(22),
            marginBottom: scaleSize(14),
            color: '#222222',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(25),
            fontWeight: '700',
          }}>
          邀请记录
        </Text>

        <MineCard
          style={{
            paddingTop: scaleSize(16),
            paddingBottom: scaleSize(4),
          }}>
          <View
            style={{
              borderRadius: scaleSize(8),
              borderWidth: 1,
              borderColor: '#E5E5E5',
              paddingVertical: scaleSize(18),
              paddingHorizontal: scaleSize(12),
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(18),
                  lineHeight: scaleSize(24),
                  fontWeight: '700',
                }}>
                {inviteProgram?.invitedCount ?? 0}人
              </Text>
              <Text
                style={{
                  marginTop: scaleSize(6),
                  color: '#8A8A8A',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                }}>
                已邀请人数
              </Text>
            </View>

            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(18),
                  lineHeight: scaleSize(24),
                  fontWeight: '700',
                }}>
                {inviteProgram?.orderedCount ?? 0}人
              </Text>
              <Text
                style={{
                  marginTop: scaleSize(6),
                  color: '#8A8A8A',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                }}>
                已下单人数
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/mine-service-allowance')}
              style={{
                flex: 1,
                alignItems: 'center',
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(18),
                    lineHeight: scaleSize(24),
                    fontWeight: '700',
                  }}>
                  {inviteProgram?.earnedAllowance ?? 0}元
                </Text>
                <Text
                  style={{
                    marginLeft: scaleSize(4),
                    color: '#B4B4B4',
                    fontSize: scaleSize(14),
                    lineHeight: scaleSize(18),
                  }}>
                  ›
                </Text>
              </View>
              <Text
                style={{
                  marginTop: scaleSize(6),
                  color: '#8A8A8A',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                }}>
                已获得服务津贴
              </Text>
            </Pressable>
          </View>

          <View style={{ marginTop: scaleSize(10) }}>
            {inviteProgram?.records.map((record, index, records) => (
              <View
                key={record.id}
                style={{
                  minHeight: scaleSize(86),
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderBottomWidth: index === records.length - 1 ? 0 : 1,
                  borderBottomColor: '#F0F0F0',
                  paddingVertical: scaleSize(12),
                }}>
                <InviteAvatar size={scaleSize(48)} />

                <View
                  style={{
                    flex: 1,
                    marginLeft: scaleSize(12),
                    marginRight: scaleSize(10),
                  }}>
                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(18),
                      lineHeight: scaleSize(24),
                      fontWeight: '500',
                    }}>
                    {record.nickname}
                  </Text>

                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: scaleSize(6) }}>
                    <Text
                      style={{
                        color: '#A1A1A1',
                        fontSize: scaleSize(13),
                        lineHeight: scaleSize(18),
                      }}>
                      {record.description}
                    </Text>

                    {typeof record.rewardAmount === 'number' ? (
                      <Text
                        style={{
                          marginLeft: scaleSize(6),
                          color: '#FF4B4B',
                          fontSize: scaleSize(13),
                          lineHeight: scaleSize(18),
                        }}>
                        +{record.rewardAmount}元
                      </Text>
                    ) : null}
                  </View>
                </View>

                <InviteRecordAction record={record} onClaim={() => void handleClaimAllowance(record.id)} />
              </View>
            ))}
          </View>
        </MineCard>
      </MinePageShell>
    </>
  );
}
