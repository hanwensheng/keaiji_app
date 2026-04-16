# ADR-0004: 抠图能力以独立 Service Seam 接入

## Status
Accepted

## Context

抠图是 DIY 编辑区中最不稳定的能力之一。当前 React Native / Expo 生态没有一个可以直接开箱即用、稳定覆盖本项目场景的开源完整抠图编辑器。

如果把抠图逻辑写死进编辑器核心，后续无论接远端服务还是接端侧模型，都会导致大范围重构。

## Decision

定义独立的 `cutout-service.ts`：

- 输入：原始图片 asset
- 输出：透明背景 PNG asset
- 编辑器只消费结果，不关心抠图内部实现

## Consequences

### Positive

- 后端服务和端侧模型可以自由替换
- 编辑器核心保持稳定
- 更方便灰度测试和失败兜底

### Negative

- 初期需要多写一层抽象

### Neutral

- 如果后期端侧模型成熟，可以保留同一接口直接替换实现

## Alternatives Considered

### 在编辑器页面里直接写抠图实现

- 拒绝原因：耦合度过高，后续切换方案代价大

## References

- [DIY 图片编辑区完整技术方案](D:/suda/keaiji_app_hui/docs/plans/2026-04-16-diy-editor-design.md)

