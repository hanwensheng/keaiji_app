import type { DiyDocument, DiyStoredDraft, DiyExportResult } from './types';

/**
 * 导出字段的唯一清单。新增预览、印刷图或工厂状态时必须先补这里，
 * 防止 DiyDocument 与旧存储格式只迁移了一半。
 */
const EXPORT_KEYS = [
  'printExportVersion', 'previewExportVersion', 'uploadedImages',
  'previewBackgroundTextureUri', 'previewForegroundTextureUri',
  'renderedPreviewUri', 'renderedPreviewRemoteUri',
  'printImg1Uri', 'printImg1RemoteUri', 'printImg2Uri', 'printImg2RemoteUri',
  'factoryTifStatus', 'factoryTifUri', 'factoryTifGeneratedAt', 'factoryTifTemplateKey', 'factoryTifError',
  'factoryCompositeStatus', 'factoryCompositeImg1Uri', 'factoryCompositeImg2Uri',
  'factoryCompositeGeneratedAt', 'factoryCompositeError',
] as const satisfies readonly (keyof DiyExportResult)[];

/** 将持久化平铺草稿转换为嵌套领域文档；深拷贝保证映射结果不会共享可变引用。 */
export function toDiyDocument(draft: DiyStoredDraft): DiyDocument {
  const cloned = JSON.parse(JSON.stringify(draft)) as DiyStoredDraft;
  const exports = Object.fromEntries(EXPORT_KEYS.map((key) => [key, cloned[key]])) as DiyExportResult;
  for (const key of EXPORT_KEYS) delete cloned[key];
  return { ...cloned, exports };
}

/** 将嵌套领域文档恢复为 v3 平铺草稿，保持现有文件、索引、订单和工厂消费者字段不变。 */
export function fromDiyDocument(document: DiyDocument): DiyStoredDraft {
  const cloned = JSON.parse(JSON.stringify(document)) as DiyDocument;
  const { exports, storageSession: _storageSession, ...draft } = cloned;
  // JSON 深拷贝会省略 undefined；显式覆盖才能确保调用方清空旧输出。
  return { ...draft, ...exports, ...document.exports } as DiyStoredDraft;
}
