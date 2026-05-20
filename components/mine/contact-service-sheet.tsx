import { Image, Linking, Pressable, Text, View } from 'react-native';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { DEFAULT_SERVICE_EMAIL, DEFAULT_SERVICE_PHONE } from '@/features/general-setting';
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
    <Text
      style={{
        color: '#9B9B9B',
        fontSize: size,
        lineHeight: size,
        fontWeight: '300',
      }}>
      ×
    </Text>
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
        minHeight: scaleSize(70),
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
          lineHeight: scaleSize(18),
          fontWeight: '400',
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
    extra: scaleSize(20),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={{
        backgroundColor: '#F7F7F7',
        minHeight: scaleSize(300),
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}>
      <View
        style={{
          minHeight: scaleSize(300),
          backgroundColor: '#F7F7F7',
          paddingTop: scaleSize(24),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}>
        <View
          style={{
            height: scaleSize(28),
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}>
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={onClose}
            style={{
              width: scaleSize(28),
              height: scaleSize(28),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <ContactSheetCloseIcon size={scaleSize(20)} />
          </Pressable>
        </View>

        <View
          style={{
            marginTop: scaleSize(12),
            alignItems: 'center',
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(19),
              lineHeight: scaleSize(27),
              fontWeight: '600',
            }}>
            联系客服
          </Text>
        </View>

        <Text
          style={{
            marginTop: scaleSize(24),
            textAlign: 'center',
            color: '#222222',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(18),
            fontWeight: '400',
          }}>
          {workingHours}
        </Text>

        <View
          style={{
            marginTop: scaleSize(26),
            gap: scaleSize(12),
          }}>
          <ContactActionCard
            iconSource={CONTACT_PHONE_ICON}
            label={`拨打 ${servicePhone} 咨询`}
            onPress={() => {
              void Linking.openURL(`tel:${servicePhone}`);
              onClose();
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
