# DIY 编辑器重构

状态：S1–S6 已迁移，用户反馈真机功能基本正常；S7 存储与编辑 Hook 已实际拆分，A–F 原目标仍有遗留，双端完整证据待补。旧领域退出清单见 [legacy-domain-retirement.md](./legacy-domain-retirement.md)。
分支：`diy_rebuild`（从 `main` 拉出；领域已接入 features/diy，画布仍复用现有实现）
开始日期：2026-10-09
数据来源：`diy_rebuild` 分支的当前代码。代码事实优先于本文。

## 本期范围

- 在本仓库**原地完全重构整个 DIY 模块的目录、页面编排、逻辑、接口、状态与画布实现**；不是重新设计 UI。
- 旧 DIY 页面的布局、样式、弹层、工具栏、按钮状态、操作顺序和交互反馈是新实现的验收基线，用户可见 UI 与操作必须保持一致。
- 画布目标是统一到 `react-native-svg` 单一绘制与命中实现；允许重写 iOS / Android 底层实现，但不得改变旧版手势、命中、越界显示和导出结果。
- 旧本地草稿不做兼容：新结构使用独立 v3 存储，新空间为空；不读取或迁移旧 v2 数据；按 2026-10-21 用户确认，旧用户草稿允许直接清理，无需兼容。
- 严格限定在 DIY 功能与其 360° 草稿预览链路；不改订单、账户、登录、工厂图合成算法与 3D Runtime 内部。为删除旧 DIY 目录，可仅迁移当前消费者到新 `features/diy` 入口，不改变其业务逻辑。

## UI 与重构边界

- **2026-10-10 执行调整**：用户确认 UI/操作层优先，允许暂时复用旧 Hook、仓储、画布与组件；已迁移页面直接切正式路由，旧页面保留，回退位置与分批任务见 [ui-operation-steps.md](./ui-operation-steps.md)。最终仍须移除旧依赖。

- **UI 不重设计**：直接复用旧版视觉语言和操作习惯，不以“新架构”作为改变页面外观或交互流程的理由。
- **已确认的能力调整**：背景与前景由旧 v2 共享 24 层改为共享 20 层；2026-10-21 按用户要求新增文字六档描边、“样式”文案及 iOS 文字输入外部点击收键盘，详见 [文字专项](./text-outline.md)。
- **功能完整重写**：页面按 `index.tsx`、`index.logic.ts`、`index.api.ts`、`index.type.ts`、`components/` 拆分；状态、命令、持久化、导出和预览进入新的 `features/diy/`。
- **跨平台实现可重写**：iOS 与 Android 可统一画布技术方案并减少平台分支，但两端都必须达到旧版可见行为与结果。
- **旧实现延迟删除**：`components/diy-editor/`、`features/diy-editor/` 与旧 workspace 在重构期继续作为对照和回退基线；只有完成全部消费者迁移、订单/工厂契约检查和 iOS/Android 人工验收后才能独立删除。
- **测试只作辅助**：自动测试用于守护图层上限、编辑命令、导出映射和预览会话等领域不变量；最终是否通过由 iOS/Android 人工 UI 与功能复测决定。

## 决策摘要

| 议题 | 结论 |
| --- | --- |
| 重构落点 | 当前仓库新分支原地重构；新代码落 `components/screens/craft/diy/` 与 `features/diy/` |
| 旧代码处理 | 重构期保留以便新旧对比；完整人工验收与消费者迁移后，才独立提交删除 |
| 完成程度 | 完全重构目录与功能实现；UI 和操作保持旧版一致；验收完成后替换旧实现 |
| 画布渲染 | 统一 `react-native-svg`（不引入 Skia）；命中外包为可降级组件（RNGH / 单一 Pressable 覆盖层） |
| 360° 预览 | 统一入口组件，纹理与印刷图解耦（按画质上限 1536 / 1024）；两段 loading |
| 大图资产 | 预览变体（最大边约 1280）+ 原图双份；编辑器渲染预览变体，导出读原图 |
| 命中与跨平台 | 统一 iOS/Android 绘制与命中实现；任何内部替换都必须保持旧版操作结果并通过双端人工验收 |
| 现有可见能力 | 图片、图层、单/双层、文字（键盘+字体/颜色）、对选中图片抠图、描边、缩放/旋转/翻转、透明度、图层排序 |
| 贴纸 | 已无入口，随重构删除相关代码 |
| 抠图图库面板 | 废弃，不迁入新模块；保留当前图片抠图 |
| 撤销/重做 | 无 UI/业务消费者，不迁入新模块；保留手势事务 |
| 旧草稿 | 不迁移，重置为空白草稿 |
| 旧版本兼容 | 不兼容旧 App 版本、旧草稿或降级安装后的数据；不保留旧目录转发层 |
| 外部消费者 | P7 前将订单、工厂图、设备、缓存、选品等当前消费者的 DIY import 迁移到 `features/diy`，不改其业务语义 |
| 回归基建 | 最小 `node:test` 单测守护领域不变量；iOS/Android 人工对照清单作为最终门禁 |
| 最终验收 | 以 iOS/Android 人工功能与视觉复测为准；自动测试仅守护少量领域不变量，可适当精简重复测试 |
| P0 样本 | 工艺模式（单层/双层）× 材质规格（裸壳/磁环）的四个组合全部保留基线 |
| SDK | 保持 Expo SDK 54 / RN 0.81，不升级 |

## 文档

- [ui-operation-steps.md](./ui-operation-steps.md)：短导航、总进度和按需阅读规则；新任务从这里开始。
- [steps/s1-s6-ui-migration.md](./steps/s1-s6-ui-migration.md)：已结束的 UI/操作迁移留痕，保留历史章节与原回退说明，按需追溯。
- [steps/s7-domain-refactor.md](./steps/s7-domain-refactor.md)：A–F 当前任务、实际拆分、验收缺口与回退门禁。
- [steps/s7-svg-canvas.md](./steps/s7-svg-canvas.md)：G 统一画布任务，可见与正式透明导出已共用 SVG，完整双端验收待补。
- [steps/s7-export-preview.md](./steps/s7-export-preview.md)：H 导出与预览任务，快照/队列/版本已接入，剩余验收见专项。
- [steps/s7-cleanup.md](./steps/s7-cleanup.md)：I 删除与收口任务，待实施。
- [legacy-domain-retirement.md](./legacy-domain-retirement.md)：旧领域文件去向与退出门禁。

- [current-state.md](./current-state.md)：文件清单与真实调用图、在用/死代码判定、能力清单、业务不变量、缺陷与平台差异。
- [target-architecture.md](./target-architecture.md)：目标分层、职责边界与模块拆分。
- [interfaces.md](./interfaces.md)：`DiyDocument`（schema v3）、编辑命令、导出快照、持久化与路由/预览会话契约。
- [implementation-guide.md](./implementation-guide.md)：实施指南——新目录结构、并行与切换策略、P0~P7 分阶段任务、关键实现细节与风险对策。
- [verification.md](./verification.md)：回归矩阵与双端 E2E 验收标准。
- [cutout-render-flicker.md](./cutout-render-flicker.md)：抠图改色/复制闪烁根因、轮廓输入优化与双端渲染专项。
- [text-outline.md](./text-outline.md)：文字六档描边、样式切换保留缩放、iOS 收键盘与待补触摸回归。
- [plan-and-estimate.md](./plan-and-estimate.md)：里程碑拆分、人周与日历周估算、依赖与风险。
- [preview-latency.md](./preview-latency.md)：360° 预览链路、入口清单、分段耗时诊断与重构目标（2026-10-09 由 `docs/3d-rebuild/` 合并迁入）。

## 当前实施进度

- 2026-10-12 文档分拆：S1–S6 已归档，S7 按 A–F/G/H/I 分文档；只调整文档组织，不改变任务完成状态。
- S1–S6 迁移已结束，用户反馈真机功能基本正常；完整重构后由测试人员整体回归，双端证据待补。
- 当前正式页面位于 components/screens/craft/diy/；领域与消费者已接入 features/diy/、v3 独立存储和共享 20 层。旧 v2 数据无需兼容或迁移，允许直接清理；不涉及账户、订单数据。
- A–F 尚未全部满足原目标：嵌套文档、命令接入、删除保护、唯一编辑入口、历史栈与独立图库清理已落地；剩余重点是孤立素材/强杀治理、其他全文保存交错、贴纸类型/渲染残留及双端验收，详见 [当前任务](./steps/s7-domain-refactor.md)。
- G/H 已有实际接入：可见画布与正式透明原图导出共用 SVG，制作缓存版本为 `print-v6-ring`，展示缓存为 `preview-v4-ring`；成品合成图含款式磁环，独立印刷纹理保持纯设计内容。快照/队列、展示纹理与印刷输出分离、大图预览及派生变体已接入。RN 保留兼容/回退；完整四组合、命中/手势、性能与 H5 验收未完成。
- 当前交付范围及自动检查以 [verification.md](./verification.md) 为准；自动回归不代替双端视觉/手势/真实存储验收，也不证明端到端性能提升。
- 当前检查命令与整体待回归项统一在 [verification.md](./verification.md)；npm run diy:test 尚未建立。G 之前需补 Android 首次拖动诊断，I 之前需完整双端验收及订单/工厂契约证据。

## 关联文档

- 立项评估：`docs/plans/2026-09-13-refactor-assessment.md`、`docs/plans/2026-09-13-refactor-workbreakdown.csv`（DIY 模块 9–12 人周）。
- 预览耗时与 DIY 待修项：`docs/diy-rebuild/preview-latency.md`（原 `docs/3d-rebuild/known-issues.md` 与 `post-rebuild-todo-diy-preview-latency.md` 已迁入并删除）。
- 架构决策：`docs/adr/0001`~`0004`。
