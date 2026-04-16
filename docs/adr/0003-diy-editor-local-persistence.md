# ADR-0003: 本地持久化采用 AsyncStorage 索引 + FileSystem 草稿目录

## Status
Accepted

## Context

DIY 编辑区需要在本地持久化：

- 草稿 JSON
- 导入图片
- 抠图结果
- 预览图
- 导出图

如果直接使用 AsyncStorage 保存完整草稿，随着图层和文本增多，数据体积会持续上升，且图片资源本身也不适合放在 AsyncStorage。

## Decision

采用：

- AsyncStorage：存草稿索引和轻量摘要
- FileSystem：存完整 `draft.json`、素材资源、预览图、导出图

## Consequences

### Positive

- 更适合大对象和多素材场景
- 草稿目录天然利于管理、删除、迁移
- 图片导入后可直接复制入沙盒保证稳定

### Negative

- 需要自己实现 Repository 与目录管理

### Neutral

- 后续如草稿规模继续变大，可平滑扩展到 SQLite 索引

## Alternatives Considered

### 全量 AsyncStorage

- 拒绝原因：不适合大 JSON 与素材文件管理

### 直接上 SQLite

- 暂未采用：当前草稿规模不大，FileSystem + 索引即可满足

## References

- [DIY 图片编辑区完整技术方案](D:/suda/keaiji_app_hui/docs/plans/2026-04-16-diy-editor-design.md)

