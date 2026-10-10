/**
 * 预览页的数据访问边界：本页无 HTTP 请求，仅访问旧内存会话。
 * 保持同一会话存储，确保编辑器、首页和订单入口仍可打开预览。
 */
export {
  readPreviewSession,
  deletePreviewSession,
} from '@/features/diy-editor/preview-session';
