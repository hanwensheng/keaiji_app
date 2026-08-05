import { Image, Linking, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { showGlobalToast } from '@/components/ui/toast-service';
import { callServicePhone, DEFAULT_SERVICE_EMAIL, DEFAULT_SERVICE_PHONE } from '@/features/general-setting';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

import { MineChevronIcon } from './mine-icons';

const CONTACT_PHONE_ICON = require('@/assets/images/ui/contact-phone.png');
const CONTACT_EMAIL_ICON = require('@/assets/images/ui/contact-email.png');

type ContactServiceSheetProps = {
  visible: boolean;
  servicePhone?: string;
  serviceEmail?: string;
  workingHours?: string;
  onClose: () => void;
};

function ContactSheetCloseIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M4 4L12 12M12 4L4 12" stroke="#999999" strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function ContactActionCard({
  iconSource,
  label,
  onPress,
  numberOfLines = 1,
}: {
  iconSource: number;
  label: string;
  onPress: () => void;
  numberOfLines?: number;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        minHeight: scaleSize(72),
        borderRadius: scaleSize(16),
        backgroundColor: '#FFFFFF',
        paddingHorizontal: scaleSize(16),
        flexDirection: 'row',
        alignItems: 'center',
      }}>
      <Image
        source={iconSource}
        resizeMode="contain"
        style={{
          width: scaleSize(20),
          height: scaleSize(20),
        }}
      />

      <Text
        numberOfLines={numberOfLines}
        style={{
          flex: 1,
          marginLeft: scaleSize(12),
          color: '#222222',
          fontSize: scaleSize(13),
          fontWeight: '400',
          includeFontPadding: false,
        }}>
        {label}
      </Text>

      <MineChevronIcon size={scaleSize(14)} color="#222222" />
    </Pressable>
  );
}

/**
 * 联系客服底部弹窗。
 */
export function ContactServiceSheet({
  visible,
  servicePhone = DEFAULT_SERVICE_PHONE,
  serviceEmail = DEFAULT_SERVICE_EMAIL,
  workingHours = '工作日 9:00-18:00',
  onClose,
}: ContactServiceSheetProps) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={{
        backgroundColor: '#F7F7F7',
        minHeight: scaleSize(264),
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}>
      <View
        style={{
          minHeight: scaleSize(264),
          backgroundColor: '#F7F7F7',
          paddingTop: scaleSize(40),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}>
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={onClose}
          style={{
            position: 'absolute',
            top: scaleSize(24),
            right: scaleSize(20),
            width: scaleSize(16),
            height: scaleSize(16),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <ContactSheetCloseIcon size={scaleSize(16)} />
        </Pressable>

        <View
          style={{
            alignItems: 'center',
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(20),
              fontStyle: 'normal',
              fontWeight: '500',
              includeFontPadding: false,
            }}>
            联系客服
          </Text>
        </View>

        <Text
          style={{
            marginTop: scaleSize(16),
            textAlign: 'center',
            color: '#222222',
            fontSize: scaleSize(16),
            fontWeight: '400',
            includeFontPadding: false,
          }}>
          {workingHours}
        </Text>

        <View
          style={{
            marginTop: scaleSize(32),
            gap: scaleSize(12),
          }}>
          <ContactActionCard
            iconSource={CONTACT_PHONE_ICON}
            label={`拨打 ${servicePhone} 咨询`}
            onPress={() => {
              void callServicePhone(servicePhone)
                .then(onClose)
                .catch((error) => {
                  showGlobalToast(error instanceof Error ? error.message : '暂时无法拨打客服电话');
                });
            }}
          />

          <ContactActionCard
            iconSource={CONTACT_EMAIL_ICON}
            label={`发送邮件：${serviceEmail}`}
            numberOfLines={1}
            onPress={() => {
              void Linking.openURL(`mailto:${serviceEmail}`);
              onClose();
            }}
          />
        </View>
      </View>
    </BottomSheetModal>
  );
}
