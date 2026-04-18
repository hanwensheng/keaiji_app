import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Text, TextInput } from 'react-native';

import { MineCard, MinePageShell, MinePrimaryButton } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const MAX_FEEDBACK_LENGTH = 500;

/**
 * 帮助与反馈页。
 */
export function HelpFeedbackScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [content, setContent] = useState('');
  const [contact, setContact] = useState('');

  const handleSubmit = () => {
    if (!content.trim()) {
      return;
    }

    showToast('反馈已提交，感谢你的建议');
    setContent('');
    setContact('');
  };

  return (
    <>
      <MinePageShell
        title="帮助与反馈"
        onBack={() => router.back()}
        footer={<MinePrimaryButton label="提交" onPress={handleSubmit} disabled={!content.trim()} />}>
        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(26),
            fontWeight: '700',
            marginBottom: scaleSize(18),
          }}>
          您所说的每一句话，我们都会认真聆听
        </Text>

        <MineCard>
          <TextInput
            maxLength={MAX_FEEDBACK_LENGTH}
            multiline
            onChangeText={setContent}
            placeholder="分享您的反馈或建议，这将帮助我们做的更好"
            placeholderTextColor="#C2C2C2"
            style={{
              minHeight: scaleSize(170),
              paddingTop: scaleSize(18),
              paddingBottom: scaleSize(18),
              color: '#222222',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(22),
              textAlignVertical: 'top',
            }}
            value={content}
          />

          <Text
            style={{
              marginBottom: scaleSize(12),
              alignSelf: 'flex-end',
              color: '#BBBBBB',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(16),
            }}>
            {content.length} / {MAX_FEEDBACK_LENGTH}
          </Text>
        </MineCard>

        <MineCard
          style={{
            marginTop: scaleSize(16),
          }}>
          <TextInput
            onChangeText={setContact}
            placeholder="留下您的邮箱或电话已获得回复（选填）"
            placeholderTextColor="#C2C2C2"
            style={{
              height: scaleSize(58),
              color: '#222222',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}
            value={contact}
          />
        </MineCard>

        <Text
          style={{
            marginTop: scaleSize(18),
            color: '#A4A4A4',
            fontSize: scaleSize(12),
            lineHeight: scaleSize(18),
          }}>
          如有需要，可拨打客服热线
          <Text style={{ color: '#666666', textDecorationLine: 'underline' }}> 400-xxx-xxxx</Text>
        </Text>
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
