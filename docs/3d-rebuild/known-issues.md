# 3D 预览相关待修项

## 双层 DIY 预览未按当前编辑场景选择图层

状态：已确认，暂未修复  
归属：DIY 预览业务组装，不属于 GLB 模型或 Three.js Runtime

### 期望行为

- 编辑“背景图”时打开预览：只展示背景场景中的内容。例如背景有 1 张图时，预览只显示这 1 张。
- 编辑“前景图”时打开预览：展示背景与前景的累计效果。例如背景有 1 张、前景有 2 张时，预览显示共 3 张。

### 当前行为与原因

`components/screens/craft/diy-editor-workspace.tsx` 打开预览时会同时导出背景和前景，再调用 `features/diy-editor/preview-session.ts` 的 `buildDiyPreviewTextures`。该函数只接收工艺模式、两张导出纹理和“是否存在前景内容”，没有接收草稿的 `activeScene`。

因此双层草稿只要存在前景内容，无论用户当前正在编辑背景还是前景，预览会话都会同时向 3D Viewer 传入 `backgroundTextureUri` 与 `foregroundTextureUri`。Viewer 只是按收到的纹理映射到 `background`/`foreground` Mesh，无法判断当前业务场景。

### 后续修复建议

由 DIY 预览会话组装层增加明确的预览场景参数：

- `background`：只传背景导出纹理，不传前景纹理。
- `foreground`：同时传背景和前景导出纹理。
- 首页、订单、“我的设计”等最终成品入口不依赖编辑器 `activeScene`，继续展示完整合成效果。

回归时至少覆盖：背景 1 张/前景 2 张、仅背景、单层、磁环，以及从首页打开最终成品预览。

## 设计页点击 360 预览后跳转较慢

状态：已确认，暂未修复  
归属：DIY 实时导出与页面跳转时序，不属于 GLB 模型或 Three.js Runtime

> 2026-09-30 补充：已用分段计时把耗时定位到跳转前的三次串行 `captureRef`（双层实测约 7.5 s / 总导出 8.8 s），
> 并补上 `[DIY导出] captureRef截图`、`线稿尺寸查询`、`画布就绪等待` 分段日志；
> 入口清单、优先级建议和复测口径见 [post-rebuild-todo-diy-preview-latency.md](./post-rebuild-todo-diy-preview-latency.md)。

### 当前行为与原因

`components/screens/craft/diy-editor-workspace.tsx` 的 `handleOpenPreview` 在执行 `router.push('/design-preview')` 之前，会等待 `InteractionManager.runAfterInteractions`，并通过 `captureOrderPrintImages({ textureResult: 'tmpfile' })` 生成当前最新纹理。

该导出任务会先截图 `composite`；单层继续截图 `foreground`，双层则继续按顺序截图 `background`、`foreground`。每次截图都需要挂载隐藏导出画布、等待 React 布局和原生 view-shot 完成，因此耗时发生在进入预览路由之前，此时 3D Runtime 尚未创建。

首页 `components/screens/craft/select-craft-screen.tsx` 只读取草稿中已经持久化的 `renderedPreviewUri`、`printImg1Uri` 和 `printImg2Uri`，创建内存 Preview Session 后立即跳转，所以体感明显更快。

### 后续修复建议

- 优先方案：先进入带明确 Loading 状态的预览页，再在后台生成最新纹理，完成后启动 3D Viewer。
- 可选方案：为编辑内容建立可校验的导出版本；内容未变化时复用最近一次完整导出，变化后才重新截图。
- 不应通过提前展示旧纹理来换取速度，否则可能让用户预览到修改前的设计。

回归时分别记录单层、双层导出耗时，并确认最新编辑内容、失败提示和返回行为一致。

## 360 预览准备期间其他编辑按钮仍可点击

状态：已确认，暂未修复  
归属：DIY 页面交互锁，不属于 3D Runtime

### 当前风险

设计页点击 360 预览后，`previewing` 目前主要用于禁用预览按钮和显示加载态，其他编辑入口仍可能响应。由于预览纹理生成和路由跳转是异步任务，用户此时点击编辑功能，可能先进入编辑页面，随后旧的预览任务完成并再次跳转到模型预览页，造成连续跳页和上下文错乱。

### 后续修复建议

- 从预览请求开始到成功跳转、失败或取消期间，使用页面级交互锁统一屏蔽编辑、保存、返回、场景切换等会改变页面或设计状态的按钮。
- 所有入口共用同一锁和请求 token；离开页面或发起新导航时使旧 token 失效，旧异步任务不得再执行 `router.push`。
- 锁定时保留明确的加载反馈；失败后必须释放锁，不能让页面永久不可操作。

回归时覆盖：点击预览后立即点击编辑/返回/场景切换、连续点击预览、导出失败，以及页面失焦后旧任务完成。
