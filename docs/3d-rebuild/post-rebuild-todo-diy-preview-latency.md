# DIY 预览导出耗时与 3D 预览入口梳理

状态：诊断结论 + 修改建议，尚未实施  
日期：2026-09-30  
归属：DIY 实时导出与路由时序，不属于 GLB 模型或 Three.js Runtime  
数据来源：Xiaomi 2509FPN0BC（Android，窗口 400×869 @3x，画质 `high` 未降级）真机日志  
关联条目：`known-issues.md`「设计页点击 360 预览后跳转较慢」

本文只做记录与建议。3D 模型加载重构期间不改动对应业务代码，待模型加载链路收口后按第 4 节优先级执行。

## 1. 结论

从 DIY 编辑器点右上角 360 预览进入 3D 页面慢，慢在**跳转到 `/design-preview` 之前的三次串行 `captureRef`**，此时 3D Runtime 尚未创建。线稿尺寸查询、画布就绪等待、纹理准备、Runtime 创建都不是主要耗时。

同一台设备同一条路径实测两次：截图阶段分别为 **17.2 s** 与 **8.8 s**，波动很大，说明还受过设备当时负载（尤其后台图片下载）影响。

### 1.1 一次完整流程的分段实测（截图总耗时 8.8 s 那次）

| 阶段 | composite | background | foreground | 备注 |
| --- | --- | --- | --- | --- |
| 线稿尺寸查询 | 不查询 | 67 ms | 80 ms | 命中缓存，线稿 1886×3902 |
| 画布就绪等待 | 1 ms | 0 ms | 0 ms | 不是瓶颈 |
| `captureRef` | 519 ms | 2334 ms | 4640 ms | 主要耗时 |

三次截图合计约 7.5 s，占 8.8 s 导出时长的约 85%（差额为固定帧等待与画布挂载/卸载）。

同一次流程的其余分段：

| 阶段 | 耗时 |
| --- | --- |
| 点击到 `InteractionManager` 回调 | 118 ms |
| 导出队列等待 | 4 ms |
| 截图任务总计 | 8809 ms |
| 纹理会话准备（含背景 480 ms、前景 737 ms） | 746 ms |
| 页面挂载到 Runtime 创建 | 1199 ms（其中 viewer→runtime 221 ms） |
| Runtime 分段总计 | 1030 ms（targetPixels 763 ms） |

串行相加约 11~12 s（估算，非单一时钟测量）。可见 DIY 入口的时间几乎全花在进入预览页之前。

### 1.2 为什么 composite 快、foreground 慢

- `composite` 是屏幕级分辨率的预览合成图，画布小。
- `background` / `foreground` 是印刷图，按线稿实际像素导出（当前出血位已禁用，导出图 = 线稿区像素 1886×3902，渲染尺寸约 629×1301 dp，密度 3）。
- foreground 比 background 慢约一倍，说明耗时与画布内的元素数量、图片解码/SVG 渲染负载强相关，而不是固定的截图开销。

## 2. 进入 3D 预览的入口清单（含进入前的动作）

3D 渲染统一走 `PhoneCaseModelViewer`（门面 `components/phone-case/phone-case-model-viewer.tsx` → `components/case-3d/case-3d-model-viewer.tsx`），舞台形态走 `PhoneCaseEffectStageViewer`。

| 入口 | 承载页面 | 进入前做了什么 | 是否现场截图 |
| --- | --- | --- | --- |
| 首页/工艺工作台草稿预览 | `select-craft-screen.tsx` → `/design-preview`（session source `craft`） | 校验背景与可预览内容，读取草稿已持久化的 `renderedPreviewUri` / `printImg1Uri` / `printImg2Uri`，组装预览纹理后立即 `router.push` | 否 |
| **DIY 编辑器右上角 360 预览** | `diy-editor-workspace.tsx` `handleOpenPreview` → `/design-preview`（session source `editor`） | 校验背景必填 → 置 `previewing`、关闭弹层 → 等 `InteractionManager.runAfterInteractions` → **串行截图 composite、background、foreground** → 组装纹理 → `router.push` | **是，双层的三次** |
| 我的设计详情 | `my-design-detail-screen.tsx` | `loadUserDesignById`，必要时 `findCatalogModelById` 兜底 GLB，再 `listCatalogBrands` 取品牌 logo，然后直接渲染预览 | 否（用远端已存图） |
| 热门作品详情 | `hot-work-detail-screen.tsx` | `getHotWorkDetailById` 后渲染 | 否 |
| 材质模型预览 | `/material-model-preview` | `resolveDiyDraftSession` + `listCatalogMaterials` 后渲染 | 否 |
| 效果选择 / 效果模型预览 | `select-effect-screen.tsx`、`/effect-model-preview` | `EffectMediaStage` → 效果舞台 Viewer | 否 |

补充事实：

- `DiyEditorPreviewModal` 组件仍在仓库中，但全仓库已无调用方；`PreviewRouteSource` 里的 `'order'` 也没有调用方。
- 这解释了体感差异：我的设计入口只做远端详情查询，不做现场截图，所以安卓上也还行；DIY 入口必须先把当前编辑内容截成三张图才能跳转。

## 3. 已加入的分段诊断日志

开关：`EXPO_PUBLIC_CASE3D_TRACE`（未配置时跟随 `__DEV__`，见 `api/env.ts`）。真机跟随：`npm run android:logs:live`。

| 日志标题 | 位置 | 作用 |
| --- | --- | --- |
| `[DIY预览] 交互等待完成` | `diy-editor-workspace.tsx` | 点击到 `InteractionManager` 回调的等待 |
| `[DIY导出] 截图任务入队 / 截图开始 / 截图完成 / 截图失败` | `captureOrderPrintImages` | 导出总时长、队列等待、三张图是否齐全 |
| `[DIY导出] 线稿尺寸查询开始 / 完成 / 失败` | `captureCanvasForExport` | 单次截图里的线稿像素解析，带 mode |
| `[DIY导出] 画布就绪等待开始 / 完成 / 失败` | `captureCanvasForExport` | 隐藏导出画布的 ready 等待，带 mode |
| `[DIY导出] captureRef截图开始 / 完成 / 失败` | `captureCanvasForExport` | 单次截图本体耗时，带 mode |
| `[我的设计] 详情查询开始 / 完成 / 失败`、`[我的设计] 目录模型查询开始 / 完成 / 失败` | `my-design-detail-screen.tsx` | 我的设计入口在渲染前的时间去向 |
| `[3D运行时] 页面至Runtime创建耗时` | `case-3d-webview.tsx` | 页面挂载到 Runtime 创建（`pageToRuntimeMs` / `viewerToRuntimeMs`） |

打印标题一律中文；日志经 `api/debug-log.ts` 脱敏，不输出签名 URL 原文。

## 4. 修改建议（按优先级）

### P0-1 把导出从跳转前移到预览页内

当前 `handleOpenPreview` 必须先拿到三张图才 `router.push`，用户全程停在编辑器等待。建议：

- 先跳转 `/design-preview` 并展示明确的加载态，纹理在预览页后台生成，完成后启动或更新 Viewer。
- 需要 Preview Session 支持「延迟纹理」契约：先给一个明确的加载状态，不接受用旧纹理占位。
- 这条与 `known-issues.md` 的同名条目一致，实施时以本节数据为准补充验收。

### P0-2 内容未变化时复用最近一次完整导出

- 为编辑内容建立可校验的导出版本（参与计算的元素、变换、素材版本）；版本一致时直接用草稿里已有的 `renderedPreviewUri` / `printImg1Uri` / `printImg2Uri`，跳过截图。
- 必须遵守现有不变量：改动设计后旧导出立即失效（版本化文件名，不覆盖固定文件名），不得让用户看到修改前的设计。

### P0-3 定位 foreground 截图为什么比 background 慢一倍

- 先用第 3 节分段日志复测，确认耗时与前景元素数量、元素类型（位图 / 抠图 / 文字 / SVG 描边）的关系。
- 检查隐藏导出画布是否渲染了编辑态专用节点（选中框、命中层、遮罩引导等不该出现在成品图里的内容）。
- 不得通过降低印刷图分辨率来提速：印刷图仍需按线稿实际像素导出，工厂合成口径不变。

待验证的假设（需要再补一层打点才能确认，不要直接当结论）：

- 每次 `captureCanvasForExport` 都会以 `${updatedAt}:${mode}` 为 key 重新挂载一整块 `DiyEditorCanvas`（见 `diy-editor-workspace.tsx` 约 2498~2543 行），三次截图 = 三次全量图层渲染 + 三次素材解码。位图素材越多、越大，重复解码成本越高；foreground 比 background 慢可能与这一点直接相关。
- 可验证方向：在同一次导出里给「画布挂载到 `onRenderReadyChange`」和「素材解码」各补一条计时，与 `captureRef截图` 对比，判断时间是在渲染前准备还是在截图本身。
- 已排除的方向：三次截图改成并行不会解决这个问题，反而会把三块高分辨率画布与解码缓冲同时压进内存，违反现有内存治理口径（原生侧同一纹理的多份位图与 WebView 渲染进程内的多份拷贝，见 `architecture.md` 资源链路与 `quality-and-tuning.md` 的显存估算）。

### P1 预览准备期间锁住会改变设计状态的操作

跳转前等待 8 s 以上会放大「预览准备期间其他编辑按钮仍可点击」的风险（`known-issues.md` 第三条）。P0-1 落地后该风险自然下降，但锁与请求 token 仍需按原条目收口。

### P2 固定帧等待与画布挂载开销

每次 `captureCanvasForExport` 固定等待 `waitForNextFrame()`（默认 `EXPORT_LAYER_CAPTURE_DELAY_MS` = 120 ms）+ `waitForNextFrame(30)` + `finally` 里的 `waitForNextFrame(20)`，三次共约 510 ms，加上 `performCaptureOrderPrintImages` 开头的 80 ms，约 0.6 s，与 1.1 节里「三次截图之和」到「截图任务总计」那约 1.2 s 的差额吻合（其余为 rAF 帧与画布挂载/卸载）。属于次要项，只有在 P0 落地后仍明显时才动。

## 5. 复测与验收

建议在同一台 Android 设备、同一份双层草稿上复测，并同时记录首页入口（不截图）作对照：

1. 单层与双层各走一次 DIY 360 预览，记录三次 `captureRef`、线稿查询、画布就绪、纹理准备、`pageToRuntimeMs`。
2. 至少复测 3 次取中位数，避免单次波动误判（本次两次差 8.4 s）。
3. 验收口径（建议与团队确认后再写死）：点击 360 预览到预览页出现明确内容 ≤ 2 s，且不得出现旧纹理。
4. 回归范围按 `keaiji-change-guard/references/regression-matrix.md` 的 DIY Editor 与 Design Preview 两节执行：单层/双层导出、提交、保存、返回、失败提示、WebView 前后台恢复。

## 6. 备注

- **贴纸预取已移除**：本分支已删除 `useDiyEditor` 对 `listRemoteStickerPresets` 的调用，因此本次日志中那一批 `sticker/*.png` 图片排队下载（单项 `waitMs` 约 10 s）不再复现，两次耗时差异的这部分干扰源已消除；复测时如果仍有大批图片下载，需要另行定位来源。
- `sticker-repository.ts` 文件本身仍保留在仓库中，当前无调用方；若后续重新启用贴纸，需要重新评估它与预览导出同时进行时的资源竞争。
- 本文未做 iOS/Android 真机回归，只整理了本次会话的日志证据与代码位置。
