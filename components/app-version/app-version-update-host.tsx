import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';

import { useAppVersionCheck } from '@/features/app-version/use-app-version-check';

import { AppVersionUpdateDialog } from './app-version-update-dialog';

const LAUNCH_ROUTES = ['/', '/service-agreement', '/privacy-policy'];

/** 在启动门禁结束后挂载检查，随后在整个应用会话中保持生效。 */
export function AppVersionUpdateHost() {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(!LAUNCH_ROUTES.includes(pathname));
  useEffect(() => {
    if (!LAUNCH_ROUTES.includes(pathname)) setEnabled(true);
  }, [pathname]);
  const update = useAppVersionCheck(enabled);

  return <AppVersionUpdateDialog update={update} onDismiss={() => {}} />;
}
