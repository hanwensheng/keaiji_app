# DIY 编辑器重构

状态：实施中（新实现并行开发；正式路由在完整功能验收前继续使用旧实现）
分支：`diy_rebuild`（从 `main` 拉出，新实现与旧生产入口并行）
开始日期：2026-10-09
数据来源：`diy_rebuild` 分支的当前代码。代码事实优先于本文。

## 本期范围

- 在本仓库**原地完全重构整个 DIY 模块**，不保留旧实现，只保证功能等价。
- 画布统一到 `react-native-svg` 单一绘制与命中实现。
- 旧本地草稿不做兼容：新结构上线即重置为空白草稿。
- 保持功能等价，允许优化 iOS / Android 双端体验。
- 严格限定在 DIY 功能与其 360° 草稿预览链路；不改订单、账户、登录、工厂图合成算法与 3D Runtime 内部。为删除旧 DIY 目录，可仅迁移当前消费者到新 `features/diy` 入口，不改变其业务逻辑。

## 决策摘要

| 议题 | 结论 |
| --- | --- |
| 重构落点 | 当前仓库新分支原地重构；新代码落 `components/screens/craft/diy/` 与 `features/diy/` |
| 旧代码处理 | 重构期保留以便新旧对比，切换后独立提交删除 |
| 完成程度 | 完全重构，删除旧实现，只保功能 |
| 画布渲染 | 统一 `react-native-svg`（不引入 Skia）；命中外包为可降级组件（RNGH / 单一 Pressable 覆盖层） |
| 360° 预览 | 统一入口组件，纹理与印刷图解耦（按画质上限 1536 / 1024）；两段 loading |
| 大图资产 | 预览变体（最大边约 1280）+ 原图双份；编辑器渲染预览变体，导出读原图 |
| 命中与无障碍 | 删除 Android 每元素常驻 Pressable 命中层；无障碍不在本次范围 |
| 现有可见能力 | 图片、图层、单/双层、文字（键盘+字体/颜色）、对选中图片抠图、描边、缩放/旋转/翻转、透明度、图层排序、undo/redo |
| 贴纸 | 已无入口，随重构删除相关代码 |
| 抠图图库面板 | 入口关闭、能力保留，不在本次重开 |
| 旧草稿 | 不迁移，重置为空白草稿 |
| 旧版本兼容 | 不兼容旧 App 版本、旧草稿或降级安装后的数据；不保留旧目录转发层 |
| 外部消费者 | P7 前将订单、工厂图、设备、缓存、选品等当前消费者的 DIY import 迁移到 `features/diy`，不改其业务语义 |
| 回归基建 | 最小 `node:test` 单测 + iOS/Android 模拟器 E2E 清单 |
| P0 样本 | 工艺模式（单层/双层）× 材质规格（裸壳/磁环）的四个组合全部保留基线 |
| SDK | 保持 Expo SDK 54 / RN 0.81，不升级 |

## 文档

- [current-state.md](./current-state.md)：文件清单与真实调用图、在用/死代码判定、能力清单、业务不变量、缺陷与平台差异。
- [target-architecture.md](./target-architecture.md)：目标分层、职责边界与模块拆分。
- [interfaces.md](./interfaces.md)：`DiyDocument`（schema v3）、编辑命令、导出快照、持久化与路由/预览会话契约。
- [implementation-guide.md](./implementation-guide.md)：实施指南——新目录结构、并行与切换策略、P0~P7 分阶段任务、关键实现细节与风险对策。
- [verification.md](./verification.md)：回归矩阵与双端 E2E 验收标准。
- [plan-and-estimate.md](./plan-and-estimate.md)：里程碑拆分、人周与日历周估算、依赖与风险。
- [preview-latency.md](./preview-latency.md)：360° 预览链路、入口清单、分段耗时诊断与重构目标（2026-10-09 由 `docs/3d-rebuild/` 合并迁入）。

## 当前实施进度

- 已完成：`features/diy/document` 纯命令、历史、查询、校验与 20 图层预算；导出计划/快照；按场景选择预览纹理；1280 预览变体工具；单一命中层 POC；`npm run diy:test`。新旧运行时图层预算已统一为 20，避免并行验收期间提示与实际规则不一致。
- 当前行为：正式路由继续使用旧实现；新页面、workspace、领域 Hook 与仓储在新目录并行开发，完整功能验收前不切正式入口。
- 待完成：P0 四组合双端证据、schema v3 仓储接管、统一 SVG 渲染器、实际截图执行器、workspace 页面与逻辑拆分、三个路由一次切换。
- 删除门禁：新实现完成后不立即删除旧代码；必须先切换正式路由并完成 iOS/Android 全功能验收，之后才能独立删除旧目录。

## 关联文档

- 立项评估：`docs/plans/2026-09-13-refactor-assessment.md`、`docs/plans/2026-09-13-refactor-workbreakdown.csv`（DIY 模块 9–12 人周）。
- 预览耗时与 DIY 待修项：`docs/diy-rebuild/preview-latency.md`（原 `docs/3d-rebuild/known-issues.md` 与 `post-rebuild-todo-diy-preview-latency.md` 已迁入并删除）。
- 架构决策：`docs/adr/0001`~`0004`。
