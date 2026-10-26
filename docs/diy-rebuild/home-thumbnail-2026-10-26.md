# 首页 DIY 缩略图缺失修复

现场 Android 2509FPN0BC 的草稿含背景文字和表情，素材列表为空，且没有 renderedPreviewUri / coverPreviewUri。首页显示“已完成设计”但缩略图灰底。检查和修复验证期间没有进入总览页，保留了原始故障条件。

首页此前仅使用图片地址，回退原始素材也无法覆盖纯文字设计。新增 DraftThumbnail：优先显示合成图；缺失或加载失败时复用 DiyEditorCanvas，按持久化场景、图片变换、文字字体和产品模板绘制缩略图。双层同时显示背景与前景，单层显示前景。此变更不修改草稿持久化或导出、下单流程。

验证结果：

- Android 原始故障首页 Fast Refresh 后显示文字和表情。
- 强制停止后冷启动、后台返回均正常显示。
- 3 个组件回归测试通过：纯文字无合成图/重挂载、合成图失败回退及新地址、单层图片变换场景。
- TypeScript 检查通过；lint 零错误，19 个已有警告；diff 空白检查通过。

本轮聚焦用户提供的 Android 现场，未重新执行 iOS 模拟器回归，未模拟两小时后台等待；也不以本轮结果证明总览 loading 的全部路径。

## 壳体效果补齐

用户指出回退缩略图缺少壳体效果。原因是新增回退画布传入 caseLineImageUri，画布因此用精调线稿替代机身底图与镜头遮罩。移除这个参数，与总览及合成图使用同一套底图/遮罩规则。

Android 实测：先截取用户当前带壳体的合成图作为参考，再临时强制组件走无合成图分支，确认壳体、镜头遮罩和文字同时显示。测试开关已移除，没有修改设备草稿。新增壳体回归测试后共 4 项通过。截图：[合成图参考](evidence/home-thumbnail-2026-10-26/composite-reference.png)、[修正后的回退画布](evidence/home-thumbnail-2026-10-26/case-fallback.png)。

变更范围仅为首页缩略图展示。仓库不存在 scripts/impact-report.sh，改为人工核对调用链：DraftThumbnail → DiyEditorCanvas → useCanvasResources，并对照总览与导出画布参数。

截图：[修复前](evidence/home-thumbnail-2026-10-26/before.png)、[Fast Refresh](evidence/home-thumbnail-2026-10-26/fast-refresh.png)、[冷启动](evidence/home-thumbnail-2026-10-26/cold-start.png)、[后台返回](evidence/home-thumbnail-2026-10-26/background-return.png)。

## 2026-10-26 提交核对

本次同时收录设置页已有的退出登录按钮样式调整：MineSecondaryButton 支持 labelStyle，设置页指定黑色、400 字重；公共按钮文字辅助函数的 color 类型与 React Native TextStyle 对齐。登录、退出登录及页面跳转逻辑没有改动。

本次重新执行的检查：

- `npm run lint`：通过，0 错误、19 个现有警告。
- `npx tsc --noEmit`：通过。
- `node --test components/home/draft-thumbnail.test.mjs`：4 项通过。
- `git diff HEAD --check`：通过。

上文 Android 真机结果为已有现场验证记录，本次提交整理未重新操作设备。沿用已有缩略图验证证据，未重复运行模拟器 guest / SMS 路线；设置页按钮外观及点击流程尚未补充运行时验证。6 张截图随本次文档一起纳入版本控制，避免文档链接在其他检出环境失效。
