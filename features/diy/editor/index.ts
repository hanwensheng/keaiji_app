/** 编辑器公共入口；useDiyEditor 组装实际状态、操作与生命周期模块。 */
export { useDiyEditor } from './use-diy-editor';
// 领域类型、配置和命令统一从编辑器公共入口导出，消费者不再拼接 document 子路径。
export * from '../document';
export * from './commands';
export * from './save-lifecycle';
export * from './state';
