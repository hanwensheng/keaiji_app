import type { PreviewSessionPayload } from '@/features/diy-editor/preview-session';

/** 预览页仅接收内存会话 ID，沿用现有路由契约。 */
export type DesignPreviewRouteParams = {
  sessionId?: string | string[];
};

export type DesignPreviewState = {
  payload: PreviewSessionPayload | null;
  contentReady: boolean;
  title: string;
  isViewMode: boolean;
  summaryText: string;
  screenMountedAt: number;
  handleBack: () => void;
};
