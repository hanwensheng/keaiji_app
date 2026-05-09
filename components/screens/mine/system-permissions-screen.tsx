import { Linking } from 'react-native';
import { useRouter } from 'expo-router';

import { MineCard, MineListRow, MinePageShell } from '@/components/mine';
import { useTransientToast } from '@/hooks/use-transient-toast';

const PERMISSION_ITEMS = [
  {
    title: '允许访问相机权限',
    description: '帮您实现拍照上传进行编辑功能',
  },
  {
    title: '允许访问相册权限',
    description: '帮您实现上传图片编辑功能',
  },
  {
    title: '允许访问位置信息权限',
    description: '根据您的位置信息快速帮你完善收货地址',
  },
];

/**
 * 系统权限管理页。
 */
export function SystemPermissionsScreen() {
  const router = useRouter();
  const { showToast } = useTransientToast();
  const permissionRowProps = {
    minHeight: 68,
    titleFontSize: 12,
    subtitleFontSize: 11,
    chevronSize: 13,
    contentPaddingVertical: 12,
    titleFontWeight: '400' as const,
  };

  const handleOpenSettings = async () => {
    try {
      await Linking.openSettings();
    } catch {
      showToast('请前往系统设置手动调整权限');
      return;
    }

    showToast('已尝试打开系统设置');
  };

  return (
    <>
      <MinePageShell title="系统权限管理" onBack={() => router.back()}>
        <MineCard>
          {PERMISSION_ITEMS.map((item, index) => (
            <MineListRow
              key={item.title}
              title={item.title}
              subtitle={item.description}
              onPress={() => void handleOpenSettings()}
              isLast={index === PERMISSION_ITEMS.length - 1}
              {...permissionRowProps}
            />
          ))}
        </MineCard>
      </MinePageShell>
    </>
  );
}
