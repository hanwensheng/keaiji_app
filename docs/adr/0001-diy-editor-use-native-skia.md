# ADR-0001: DIY 编辑区采用 React Native 原生编辑器与 Skia 引擎

## Status
Accepted

## Context

DIY 图片编辑区需要实现：

- 多元素画布
- 图片 / 文字 / 贴纸 / 抠图结果独立编辑
- 选中框与操作手柄
- 图层管理
- 本地持久化
- 回填编辑

项目当前为 Expo Router + React Native App，用户明确要求以 App 为主，而不是优先走 WebView。

## Decision

采用：

- React Native 原生页面
- `@shopify/react-native-skia` 作为画布渲染引擎
- `react-native-gesture-handler + react-native-reanimated` 作为交互层

不采用 WebView + Fabric/Konva 作为正式主方案。

## Consequences

### Positive

- 与现有 App 架构一致
- UI 与导航统一
- 可百分百贴合 Figma
- 本地存储与回填编辑更顺

### Negative

- 需要自研选中态、手柄、命中检测、图层逻辑
- 初期开发成本高于 Web 画布嵌入

### Neutral

- 可保留 Web 方案作为原型验证备选，但不进入正式架构

## Alternatives Considered

### WebView + Fabric/Konva

- 优点：原型快，画布能力成熟
- 缺点：不适合当前 App 主架构，桥接与原生体验成本高

## References

- [DIY 图片编辑区完整技术方案](D:/suda/keaiji_app_hui/docs/plans/2026-04-16-diy-editor-design.md)
- [react-native-skia](https://github.com/Shopify/react-native-skia)

