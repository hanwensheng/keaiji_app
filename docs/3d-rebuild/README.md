# 3D 模型预览重构

状态：核心代码与自动检查已完成，等待补齐 iOS/Android 运行和压力验收
开始日期：2026-09-16

本目录记录本地 WebView + Three.js 3D 预览重构。代码事实优先于本文。

## 本期范围

- 完整替换单模型设计预览和多模型效果舞台的渲染核心。
- 保持 `components/phone-case` 的业务接口不变。
- 接收现有 DIY 合成纹理，但不修改 DIY 编辑器、草稿、订单和工厂图口径。
- 为模型、纹理、WebView 和 WebGL 建立有界加载、失败恢复和主动释放。

## 文档

- [architecture.md](./architecture.md)：模块、数据流、状态和资源所有权。
- [interfaces.md](./interfaces.md)：React 兼容接口、Bridge 协议和模型契约。
- [quality-and-tuning.md](./quality-and-tuning.md)：清晰度范围、显存估算，以及灯光、手势等 Runtime 参数的调试方法。
- [verification.md](./verification.md)：自动检查与双端验收矩阵。
- [known-issues.md](./known-issues.md)：已确认但不属于本期 3D 核心重构的业务待修项。
- [post-rebuild-todo-diy-preview-latency.md](./post-rebuild-todo-diy-preview-latency.md)：重构后待办——DIY 预览导出耗时定位、3D 预览入口清单与优化优先级。
- [CHANGELOG.md](./CHANGELOG.md)：本分支变更记录。

历史调研：`docs/3D预览实现与闪退优化方案.md` 和 H5 方案仅用于解释决策，不是当前实现说明。
