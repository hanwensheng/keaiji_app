# DIY 360° 预览链路与耗时专项

> 归属：DIY 模块（预览入口、纹理准备、交互锁）。
> 状态：历史诊断 + 当前目标；2026-10-14 H2/H3 已接入独立预览尺寸/活动场景计划、共享队列、准备期触摸锁和临时 session 释放。尚无本批性能实测，延迟纹理会话未实施。
> 来源：原 `docs/3d-rebuild/post-rebuild-todo-diy-preview-latency.md` 与 `docs/3d-rebuild/known-issues.md` 中的 DIY 条目，2026-10-09 合并搬迁至此。

## 1. 结论

2026-10-14 当前实现：工作区预览已从高清印刷截图分离，按当前画质上限生成临时 composite 和所需背景/前景纹理；不查询线稿像素、不写草稿印刷字段。双层总览/精调均按场景：背景为 2 张，前景为 3 张，单层为 2 张，全部串行；保留低清 composite 是为了模型失败时仍能展示当前场景的平面设计。准备阶段锁工作区触摸并支持后台/失焦取消，跳转仍在纹理齐备后执行，路由只传 sessionId。首页入口沿用持久图。下列 8.8s/17.2s 是改造前历史数据，不能当成本批耗时或提速证据。

从 DIY 编辑器点右上角 360° 预览进入 3D 页面慢，慢在**跳转到 `/design-preview` 之前的三次串行 `captureRef`**，此时 3D Runtime 尚未创建。线稿尺寸查询、画布就绪等待、Runtime 创建都不是主要耗时。

同一台设备同一条路径实测两次：截图阶段分别为 **17.2 s** 与 **8.8 s**，波动很大，说明还受设备当时负载（尤其后台图片下载）影响。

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

### 1.2 为什么 composite 快、foreground 慢

- `composite` 是屏幕级分辨率的预览合成图，画布小。
- `background` / `foreground` 是印刷图，按线稿实际像素导出（出血位已禁用，导出图 = 线稿区像素 1886×3902，渲染尺寸约 629×1301 dp，密度 3）。
- foreground 比 background 慢约一倍，说明耗时与画布内元素数量、图片解码/SVG 渲染负载强相关，而不是固定的截图开销。

## 2. 360° 预览入口清单（含进入前动作）

3D 渲染统一走 `PhoneCaseModelViewer`（门面 `components/phone-case/phone-case-model-viewer.tsx` → `components/case-3d/case-3d-model-viewer.tsx`），舞台形态走 `PhoneCaseEffectStageViewer`。

| 入口 | 承载页面 | 进入前做了什么 | 是否现场截图 |
| --- | --- | --- | --- |
| 首页/工艺工作台草稿预览 | `select-craft-screen.tsx` → `/design-preview`（session source `craft`） | 校验背景与可预览内容，读取草稿已持久化的 `renderedPreviewUri` / `printImg1Uri` / `printImg2Uri`，组装预览纹理后立即 `router.push` | 否 |
| **DIY 编辑器右上角 360° 预览** | `diy-editor-workspace.tsx` `handleOpenPreview` → `/design-preview`（session source `editor`） | 校验背景必填 → 置 `previewing`、关闭弹层 → 等 `InteractionManager.runAfterInteractions` → **串行截图 composite、background、foreground** → 组装纹理 → `router.push` | **是，双层三次** |
| 我的设计详情 | `my-design-detail-screen.tsx` | `loadUserDesignById`，必要时 `findCatalogModelById` 兜底 GLB，再 `listCatalogBrands` 取品牌 logo，然后直接渲染预览 | 否（用远端已存图） |
| 热门作品详情 | `hot-work-detail-screen.tsx` | `getHotWorkDetailById` 后渲染 | 否 |
| 材质模型预览 | `/material-model-preview` | `resolveDiyDraftSession` + `listCatalogMaterials` 后渲染 | 否 |
| 效果选择 / 效果模型预览 | `select-effect-screen.tsx`、`/effect-model-preview` | `EffectMediaStage` → 效果舞台 Viewer | 否 |

补充事实：

- 全仓库只有两个页面会跳 `/design-preview`：编辑器的 `handleOpenPreview`（现场截图）与首页草稿的 `select-craft-screen`（不截图）。
- 我的设计详情、热门作品详情等**不走 Preview Session**，它们直接渲染 `PhoneCaseDesignPreview`，等待来自 `features/case-3d` 的模型解析与纹理会话。
- `DiyEditorPreviewModal` 组件仍在仓库中，但已无调用方；`PreviewRouteSource` 里的 `'order'` 也没有调用方。
- 因此体感差异来自：编辑器入口必须先把当前编辑内容截成三张图才能跳转；列表/详情入口只做远端查询或直接渲染。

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

## 4. 重构目标（本次实施）

### P0-1 纹理分辨率与印刷图解耦

预览纹理不再按线稿像素（1886×3902）截图，改为按画质上限生成（`CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY`：`high`=1536 / `low`=1024）。当前链路是「先超大尺寸截图 → 再被 `texture-session` 降采样一次」，属于重复解码与缩放。印刷图仍在保存/提交/下单时按线稿像素生成，工厂合成口径不变。

### P0-2 把导出从跳转前移到预览页内

当前 `handleOpenPreview` 必须先拿到三张图才 `router.push`，用户全程停在编辑器等待。目标为两段 loading：

1. 编辑器内明确「正在生成预览图」加载态，期间冻结会改变设计状态的入口；
2. 跳转后进入 3D 页，显示模型加载态。

预览会话需要支持「延迟纹理」契约，不接受用旧纹理占位。

### P0-3 列表入口复用已保存的高清印刷图

`craft` 列表入口不重新截图，直接复用草稿已保存的高清 `printImg1Uri` / `printImg2Uri`，再由纹理会话限至当前画质上限。双层 3D 必须保留背景/前景两张独立纹理，不能以 `renderedPreviewUri` 合成展示图替代。编辑页预览仍从最新快照临时生成低清纹理；该结果只存在于 Preview Session，不新增草稿字段。改动设计后既有高清导出必须立即失效（版本化文件名，不覆盖固定文件名），不得让用户看到修改前的设计。

### P0-4 统一 DIY 草稿入口的纹理管线

统一封装 `editor` 与 `craft` 两个 DIY 草稿入口，参数区分「编辑态现场生成」与「首页草稿复用已存图」，两态都以画质上限准备纹理。我的设计、热门作品保持既有 `PhoneCaseDesignPreview` 路径，只作为回归观察项；如需统一四类入口，另立跨模块专项。

### P1 预览准备期间锁住会改变设计状态的操作

从预览请求开始到成功跳转、失败或取消期间，使用页面级交互锁统一屏蔽编辑、保存、返回、场景切换等按钮。所有入口共用同一锁和请求 token；离开页面或发起新导航时使旧 token 失效，旧异步任务不得再执行 `router.push`。锁定时保留明确加载反馈；失败后必须释放锁。

### P2 固定帧等待与画布挂载开销

每次 `captureCanvasForExport` 固定等待 `waitForNextFrame()`（默认 `EXPORT_LAYER_CAPTURE_DELAY_MS` = 120 ms）+ `waitForNextFrame(30)` + `finally` 中的 `waitForNextFrame(20)`，三次共约 510 ms，加上 `performCaptureOrderPrintImages` 开头的 80 ms，约 0.6 s。属次要项，P0 落地后仍明显才处理。

## 5. 已知限制

### 历史：360° 预览准备期间其他编辑按钮仍可点击（H3 已接入触摸锁）

设计页点击 360° 预览后，`previewing` 目前主要用于禁用预览按钮和显示加载态，其他编辑入口仍可能响应。由于预览纹理生成和路由跳转是异步任务，用户此时点击编辑功能，可能先进入编辑页面，随后旧的预览任务完成并再次跳转到模型预览页，造成连续跳页和上下文错乱。收口方案见 P1。

### 历史：双层 DIY 预览未按当前编辑场景选择图层（H3 已接入活动场景）

- 期望：编辑「背景图」时打开预览只展示背景内容；编辑「前景图」时展示背景与前景的累计效果。
- 现状：`buildDiyPreviewTextures` 只接收工艺模式、两张导出纹理与「是否存在前景内容」，没有接收 `activeScene`；双层草稿只要存在前景内容就会同时传 `backgroundTextureUri` 与 `foregroundTextureUri`。
- 收口方案：预览会话显式接收 `activeScene`——`background` 只传背景导出纹理；`foreground` 传背景 + 前景；首页/订单/我的设计等最终成品入口不传，展示完整合成。

### DIY 编辑器不支持动图输入（GIF / 动画 WebP）

选图阶段已拦截。Android 精调页图层由 `react-native-svg` 的 `<Image>` 渲染，底层 Fresco 解码多帧图片时拿不到可用的 `CloseableBitmap`，原生 `ImageView` 会在 null Bitmap 上调用 `getWidth()` 抛 `NullPointerException` 崩溃；动画 WebP 即使不崩溃也会让 `features/case-3d/texture-session.ts` 的纹理静默为空。iOS 走 SDWebImage 取首帧，不受影响。当前用 `features/diy-editor/image-format.ts` 读文件头字节判定，命中 GIF（`GIF87a`/`GIF89a`）或动画 WebP（`VP8X` 动画标志位或 `ANIM` 块）时提示「暂不支持动图，请选择静态图片。」并放弃写入草稿；静态 WebP、PNG、JPEG 不受影响。

## 6. 复测与验收

在同一台 Android 设备、同一份双层草稿上复测，并同时记录首页入口（不截图）作对照：

1. 单层与双层各走一次 DIY 360° 预览，记录纹理生成、线稿查询、画布就绪、`captureRef`、`pageToRuntimeMs` 分段耗时。
2. `editor` 与 `craft` 两类 DIY 草稿入口分别记录「点击 → 图片 loading 完成 → 跳转 → 模型显示」，至少复测 3 次取中位数；我的设计、热门作品只记录其既有路径的结果，不纳入本期统一入口验收。
3. 验收口径（建议与团队确认后再写死）：点击 360° 预览到预览页出现明确内容 ≤ 2 s，且不得出现旧纹理。
4. 回归范围按 `.codex/skills/keaiji-change-guard/references/regression-matrix.md` 的 DIY Editor 与 Design Preview 两节执行。

## 7. 备注

- **贴纸预取已移除**：`useDiyEditor` 已不再调用 `listRemoteStickerPresets`，此前日志里 `sticker/*.png` 排队下载（单项 `waitMs` 约 10 s）不再复现。
- **模块边界**：DIY 侧优化止于「传更小纹理 + 统一入口组件 + 两段 loading」。模型解析与纹理会话本身的耗时（模型解析 12 s 超时、单张纹理 20 s 超时）属 `features/case-3d`，不在本次 DIY 重构范围内；若列表/详情入口仍偏慢，另立 3D 专项。
- **`toDataURL` 已排除**：`react-native-svg@15.12.1` 的 `toDataURL` 在 Android 于 UI 线程同步 `Bitmap.createBitmap` + `drawChildren` + PNG 压缩 + `Base64.encodeToString`；1886×3902 时一次性分配约 29 MB ARGB_8888 位图并产出 base64，比 `view-shot` 更差，不采用。
- `sticker-repository.ts` 仍保留在仓库中且无调用方；本次重构将随贴纸能力一并删除。
