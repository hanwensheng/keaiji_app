export type AppVersionInfo = {
  currentVersion: string;
  latestVersion?: string;
  title?: string;
  content?: string;
  downloadUrl?: string;
  updateType?: number;
};

export type AppVersionCheckResult = AppVersionInfo & {
  hasUpdate: boolean;
};

