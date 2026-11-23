import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { MineCheckbox } from '@/components/mine';
import { getCurrentAccountStorageScope } from '@/features/account/repository';
import { acceptMaterialCopyrightConsent, hasMaterialCopyrightConsent } from '@/features/account/material-copyright-consent';
import { getDiyDraftSessionVersion, isDiyDraftSessionReady } from '@/features/diy/draft';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';
import { useTransientToast } from '@/hooks/use-transient-toast';

type Phase = 'loading' | 'prompt' | 'saving' | 'closing-accept' | 'closing-reject' | 'accepted';

/** 统一拦住单层、双层和已有草稿入口，确认前不挂载编辑工作区。 */
export function MaterialCopyrightGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [checked, setChecked] = useState(false);
  const busyRef = useRef(false);
  const sessionVersion = useRef(getDiyDraftSessionVersion()).current;
  const goBack = useSafeRouterBack();
  const { showToast } = useTransientToast();
  const { scaleSize } = useDesignScale();
  const { height } = useWindowDimensions();
  const bottomPadding = useBottomSafeSpacing({ minimum: scaleSize(20), iosExtra: scaleSize(20) });

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const scope = await getCurrentAccountStorageScope();
        const accepted = await hasMaterialCopyrightConsent(scope);
        if (active) setPhase(accepted ? 'accepted' : 'prompt');
      } catch {
        if (active) setPhase('prompt');
      }
    })();
    return () => { active = false; };
  }, []);

  const accept = async () => {
    if (!checked || busyRef.current || phase !== 'prompt') return;
    busyRef.current = true;
    setPhase('saving');
    try {
      const scope = await getCurrentAccountStorageScope();
      if (sessionVersion !== getDiyDraftSessionVersion() || !isDiyDraftSessionReady()) return;
      await acceptMaterialCopyrightConsent(scope);
      if (sessionVersion === getDiyDraftSessionVersion() && isDiyDraftSessionReady()) {
        setPhase('closing-accept');
      }
    } catch {
      if (sessionVersion === getDiyDraftSessionVersion()) {
        busyRef.current = false;
        setPhase('prompt');
        showToast('确认保存失败，请重试');
      }
    }
  };

  const reject = () => {
    if (busyRef.current || phase !== 'prompt') return;
    busyRef.current = true;
    setPhase('closing-reject');
  };

  if (phase === 'accepted') return children;

  const disabled = !checked || phase !== 'prompt';
  return (
    <View style={{ flex: 1, backgroundColor: '#F2F2F2' }}>
      <BottomSheetModal
        visible={phase === 'prompt' || phase === 'saving'}
        onClose={reject}
        onAfterClose={() => {
          if (phase === 'closing-reject') goBack();
          if (phase === 'closing-accept') setPhase('accepted');
        }}
        sheetStyle={{
          maxHeight: height * 0.9,
          borderTopLeftRadius: scaleSize(24),
          borderTopRightRadius: scaleSize(24),
        }}>
        <ScrollView
          bounces={false}
          contentContainerStyle={{
            paddingTop: scaleSize(40),
            paddingHorizontal: scaleSize(20),
            paddingBottom: bottomPadding,
          }}>
          <Text style={{
            color: '#222222', fontSize: scaleSize(20), fontWeight: '500',
            textAlign: 'center', includeFontPadding: false,
          }}>
            素材版权承诺
          </Text>
          <Text style={{
            marginTop: scaleSize(16), color: '#999999', fontSize: scaleSize(16),
            lineHeight: scaleSize(25), includeFontPadding: false,
          }}>
            我确认本次上传的图片、文字素材，拥有完整版权、肖像、商标授权，不会侵犯第三方权益。因素材侵权产生的全部责任由本人承担，平台有权拒绝制作、下架设计、暂停订单并封禁账号。
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: scaleSize(24), gap: scaleSize(8) }}>
            <MineCheckbox checked={checked} onPress={() => { if (phase === 'prompt') setChecked(value => !value); }} />
            <Text onPress={() => { if (phase === 'prompt') setChecked(value => !value); }} style={{ color: '#222222', fontSize: scaleSize(14) }}>
              已阅读并同意
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: scaleSize(15) }}>
            <Pressable
              accessibilityRole="button"
              disabled={phase !== 'prompt'}
              onPress={reject}
              style={{
                flex: 1, height: scaleSize(50), borderRadius: scaleSize(999),
                borderWidth: 1, borderColor: '#ABABAB', backgroundColor: '#FFFFFF',
                alignItems: 'center', justifyContent: 'center',
              }}>
              <Text style={{ color: '#222222', fontSize: scaleSize(14), includeFontPadding: false }}>不同意</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => { void accept(); }}
              style={{
                flex: 1, height: scaleSize(50), borderRadius: scaleSize(999),
                backgroundColor: '#222222', opacity: disabled ? 0.4 : 1,
                alignItems: 'center', justifyContent: 'center',
              }}>
              <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '500', includeFontPadding: false }}>同意</Text>
            </Pressable>
          </View>
        </ScrollView>
      </BottomSheetModal>
    </View>
  );
}
