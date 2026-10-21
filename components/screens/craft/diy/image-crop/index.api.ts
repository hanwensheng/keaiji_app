/**
 * 裁剪页数据访问边界：使用新草稿领域与 Expo 图片处理。
 * 不新增请求、DTO 映射、持久化 key 或第二套草稿状态；S7 接入新领域时替换此处。
 * 抠图服务、素材复制与导出失效仍由领域仓储负责。
 */
export { addImageAssetToDraft, loadDiyDraft } from '@/features/diy/draft';
export { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
export { deleteFileIfExists, IS_WEB } from '@/utils/file-system';
