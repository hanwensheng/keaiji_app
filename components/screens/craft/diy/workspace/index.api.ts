/**
 * 工作区接口边界：本阶段没有新增请求或 DTO 映射。
 * 字体下载/目录经此窄边界复用旧领域，S5 不改变缓存或接口契约。
 * 选中图片抠图需要领域事务，仍以 useDiyEditor 回调注入，不制造第二套请求。
 */
export {
  ensureDiyRemoteFont, getDiyRemoteFontDefaultVariant, getDiyRemoteFontVariant,
  isDiyRemoteFontCached, listRemoteDiyFonts, restoreCachedDiyFont,
} from '@/features/diy-editor/font-repository';
