import { Linking } from 'react-native';

import { ConfirmDialogModal } from '@/components/ui/confirm-dialog-modal';
import type { AppVersionCheckResult } from '@/features/app-version';
import { useTransientToast } from '@/hooks/use-transient-toast';

export function AppVersionUpdateDialog({ update, onDismiss }: {
  update: AppVersionCheckResult | null;
  onDismiss: () => void;
}) {
  const { showToast } = useTransientToast();
  if (!update) return null;
  const forceUpdate = update.updateType === 2;

  const handleUpgrade = async () => {
    const targetUrl = update.downloadUrl?.trim();
    if (!targetUrl) {
      showToast('暂未获取到下载地址，请稍后重试。');
      if (!forceUpdate) onDismiss();
      return;
    }
    try {
      await Linking.openURL(targetUrl);
    } catch {
      showToast('打开下载链接失败，请稍后重试。');
    } finally {
      if (!forceUpdate) onDismiss();
    }
  };

  return (
    <ConfirmDialogModal
      visible
      title={update.title || '发现新版本'}
      message={update.content || '检测到新版本，是否立即升级？'}
      footerText={update.latestVersion ? '最新版本：v' + update.latestVersion : undefined}
      cancelLabel={forceUpdate ? '' : '稍后再说'}
      dismissible={!forceUpdate}
      confirmLabel="立即升级"
      onCancel={() => { if (!forceUpdate) onDismiss(); }}
      onConfirm={() => { void handleUpgrade(); }}
    />
  );
}
