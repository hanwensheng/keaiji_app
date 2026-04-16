# ADR-0002: DIY 链路采用 Draft-First 草稿模型

## Status
Accepted

## Context

当前项目效果页与材质页主要依赖路由参数回传，但 DIY 编辑区加入后，状态维度显著增加：

- 手机型号
- 工艺
- 材质
- 背景 Scene
- 前景 Scene
- 元素图层
- 素材资产
- 预览图

继续采用零散参数回传会导致状态难以维护，且无法稳定支持回填编辑与本地草稿。

## Decision

采用 Draft-First：

- 在选择型号后创建或绑定一个 `draftId`
- 效果、材质、DIY 编辑区都围绕这个 `draftId` 工作
- 手机工艺页展示的是该草稿的摘要状态

## Consequences

### Positive

- 所有配置统一归档
- 支持本地草稿恢复
- 支持后续草稿列表、删除设计、继续编辑
- 避免复杂页面参数拼装

### Negative

- 需要引入更正式的状态管理与仓储层

### Neutral

- 当前简单页面回传逻辑会逐步被 Draft Store 替代

## Alternatives Considered

### 继续使用路由参数

- 拒绝原因：一旦接入 DIY 编辑器，参数复杂度会迅速失控

## References

- [DIY 图片编辑区完整技术方案](D:/suda/keaiji_app_hui/docs/plans/2026-04-16-diy-editor-design.md)

