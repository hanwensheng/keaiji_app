# DIY 铺满图片边缘修复

## 原因与影响范围

精调画布使用 modelDrawImg 线稿展示边界，却用 modelImg 真机图的 Alpha 裁切设计。当前设备上的素材已经是 cover，变换范围超过画布；真机图透明边缘与线稿外轮廓不一致，导致侧边出现缝隙。选中时的越界辅助又按线稿内侧圆角排除，存在两套边界。

所属模块为 features/diy/image 的线稿解析与 components/diy-canvas 的共享 SVG 绘制面。上游是机型模板资源，下游是使用可见画布的编辑及缩略展示。线稿解析在已有逐行扫描中生成实心外轮廓，主图与越界辅助使用互补蒙版；没有有效线稿结果时保留原图片蒙版兜底。合并直边共线点，当前 iOS 线稿路径约 10 KB。

本线稿专项不修改草稿字段、AsyncStorage/FileSystem 持久化格式、透明高清导出、工厂合成、3D Runtime 或订单行为。编辑确认仍只保存设计；本专项无原生或生成 bundle 变更。精调工具栏的滚动/尺寸调整、后续 3D 修复及地址刷新改动独立于本线稿修复，按用户“提交全部代码”的要求一并纳入 [本次提交记录](../daily-reports/2026-10-23-DIY与预览修复提交记录.md)。

## 验证

- Android 真机 2509FPN0BC（定向 ADB 7f4e5881）：现有 Dev Client + Metro 热更新，当前问题图片的侧边与圆角恢复覆盖；返回概览与重新进入编辑后的画面已检查。
- iOS Simulator iPhone 18 Pro / iOS 27.0：现有 Dev Client + Metro，检查修复前后画面，执行确认保存、返回概览、重新进入编辑；白边没有复现。使用当前可用 Cindy Computer Use 操作。
- node --test components/diy-canvas/*.test.mjs features/diy/image/canvas-parsing.test.mjs：68 项通过。新增逐像素轮廓覆盖与 SVG 互补蒙版回归，保留无有效线稿时的图片蒙版测试。
- npm run lint：0 errors，19 条未改动文件中的现有 warnings。
- npx tsc --noEmit：通过。
- git diff --check：通过。

本轮为白边问题定向验证，未完成完整单/双层正常操作及 guest/SMS 登录 E2E，不能视为完整技能验收。技能指定的 mcp__node_repl__js 在当前工具中不可用；双端画面证据与实际执行的保存/重新进入检查不替代这些未执行分支。
