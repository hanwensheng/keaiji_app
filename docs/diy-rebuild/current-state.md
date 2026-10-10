# DIY 模块现状梳理

> 核对日期：2026-10-09  
> 核对分支：`diy_rebuild`（与 `main` 代码一致，仅新增文档）  
> 事实来源：当前代码与运行时行为。本文结论如与旧文档冲突，以代码为准。
> 校准补充（2026-10-10，S1 前）：此前已经实现的 v3 代码已废弃，本文件冻结当时的旧实现基线。S1/S2 已将 DIY 入口、预览页和工作区视图/逻辑拆到新页面目录并接正式入口；画布、领域、裁剪与未迁移操作组件仍复用旧实现。`features/diy/` 与 schema v3 尚未实现；当前状态和后续步骤见 ui-operation-steps.md。
> 基线说明：本文记录的旧页面 UI、弹层、工具栏、操作顺序、手势反馈和输出结果均是重构验收基线。本次允许重写目录、逻辑和跨平台画布实现，不允许把内部重构演变为视觉或操作改版。

## 1. 一句话结论

DIY 不是“一个页面 + 一个画布”，而是由**草稿仓储、编辑状态机、页面编排、双平台画布绘制、导出截图、3D 预览组装**六层共同决定同一份设计的表现，整体约 14.3k 行集中在 5 个巨型文件里。用户可见能力（图片、图层、文字、抠图、描边、单双层）都已实现并能用，但入口、规则与平台分支散落在页面层，且仓库内存在与在实现**并行的一套死代码**（旧工具栏、旧面板、贴纸），这是本次完全重构的主要动因。

## 2. 规模与文件清单

| 文件 | 行数 | 职责 |
| --- | --- | --- |
| `components/screens/craft/diy-editor-workspace.tsx` | 3315 | 单/双层工作区：总览态与精调态、导出时机、前后台恢复、预览跳转、导航耦合 |
| `features/diy-editor/repository.ts` | 2203 | 草稿 AsyncStorage/FileSystem、素材复制、裁剪/抠图写盘、schema 清理、远端抠图库同步 |
| `features/diy-editor/use-diy-editor.ts` | 2135 | 编辑状态机：图层操作、文字、抠图、描边、undo/redo、保存、提交 |
| `components/diy-editor/panels/diy-editor-panels.tsx` | 1405 | 面板集合：图片面板（在用）、抠图面板（在用）、图层面板（在用）、文字/贴纸/抠图说明（死代码） |
| `components/diy-editor/diy-editor-canvas.tsx` | 1008 | 画布装配：iOS `MaskedView` 分支 / Android `react-native-svg` 分支、命中层、导出画布参数 |
| `components/diy-editor/diy-editor-overview.tsx` | 454 | 总览态 |
| `components/screens/craft/diy-image-crop-screen.tsx` | 728 | 独立裁剪页 |
| `components/screens/craft/design-preview-screen.tsx` | 301 | 3D 设计预览承载页 |
| `components/screens/craft/diy-editor-workspace/**` | 1272 | 已拆出的抠图/描边/文字 sheet 与 hooks |
| `components/diy-editor/**` 其余 | ~2.2k | 图层元素、SVG 图层、选中浮层、刻度尺、透明度条、图标等 |
| `features/diy-editor/**` 其余 | ~3.2k | 类型、常量、utils、crop-utils、字体仓储、抠图轮廓、线稿内侧裁切、PNG Alpha 解码、翻转变体缓存、图片格式判定、预览会话 |

合计约 **14.3k 行**（features 7445 + components 6904 + workspace 子目录已含在 components 内）。

## 3. 运行时结构（真实调用图）

```text
app/diy-editor.tsx            (薄路由)
  └─ DiyEditorScreen
       ├─ useDiyEditor({draftId, modelName, brandName})   → 单例编辑状态机
       └─ craftMode === 'dual' ? DualLayerDiyEditorScreen : SingleLayerDiyEditorScreen
            └─ DiyEditorWorkspace mode='single' | 'dual'   ← 真正的编排中心（3315 行）
                 ├─ workspaceMode 'overview' → DiyEditorOverview → DiyEditorCanvas(只读)
                 └─ workspaceMode 'editor'   → 精调态
                      ├─ DiyEditorCanvas（可见画布）
                      │    ├─ iOS / 非 Android：MaskedView + DiyCanvasElement(RN Image)
                      │    └─ Android：DiyCanvasSvgLayers（react-native-svg 绘制面）
                      │         + 常驻 Pressable 命中层 + 翻转 PNG 变体缓存
                      ├─ DiyEditorRuler / DiyEditorOpacitySlider / 选中操作条
                      ├─ DiyImagePanel / DiyCutoutPanel / DiyLayersPanel（底部面板）
                      ├─ use-text-editor + TextKeyboardInput + 字体/颜色 sheet
                      ├─ use-image-outline-editor + ImageOutlineEditorSheet
                      └─ use-selected-image-cutout + DiySelectedImageCutoutDialog
       └─ 隐藏导出画布（编辑区的兄弟节点，不在 overflow:hidden 内）
            └─ captureRef('composite' | 'background' | 'foreground') → 导出图

app/diy-image-crop.tsx → DiyImageCropScreen（选图后裁剪，写回草稿资产）
app/design-preview.tsx → DesignPreviewScreen（消费内存 Preview Session + texture-session → 3D）
```

## 4. 用户可见能力清单（重构必须等价保留）

| 能力 | 入口 | 实现位置 | 备注 |
| --- | --- | --- | --- |
| 图片导入（相机/相册） | 精调态底部“图片” | `use-diy-editor.addImageFromPicker` + `DiyImagePanel` | 动图在选图后按文件头拦截 |
| 图片裁剪 | 裁剪页 | `diy-image-crop-screen` + `crop-utils` | 自由/4:3/9:16/1:1 |
| 拖动 | 画布手势 | `beginElementGesture/updateSelectedTransform/finishElementGesture` | |
| 缩放/旋转 | 精修条“缩放/旋转” + `DiyEditorRuler` | 同上 | 角度归一化 0–360° |
| 水平/垂直翻转 | 选中操作条 | `flipSelectedElement` | Android 生成真实 PNG 变体再渲染 |
| 透明度 | `DiyEditorOpacitySlider` | `updateSceneOpacity` / 元素 opacity | |
| 复制 / 删除 | 选中操作条 | `duplicateSelectedElement` / `deleteSelectedElement` | |
| 图层排序 | `DiyLayersPanel` | `moveLayerToEdgeById` 等 | 图层数组自底向顶是唯一排序事实 |
| 显示/锁定 | `DiyLayersPanel` | `toggleSelectedVisible` / `toggleSelectedLocked` | |
| 撤销/重做 | 选中操作条 | historyPast/historyFuture | 快照式 |
| 双击铺满/还原 | 画布双击 | `toggleFillImage` | cover ⇄ contain |
| 单/双层场景切换 | 工作区 | `selectScene` + activeScene | 双层步骤 2 不能编辑步骤 1 图层 |
| 文字（键盘输入） | 精修条“文字” | `use-text-editor` + `TextKeyboardInput` | 正常可用 |
| 文字字体/颜色 | 文字 sheet | 字体仓储（远端字体）+ HSV 取色 | 正常可用 |
| 描边 | 精修条“描边” | `use-image-outline-editor` + `ImageOutlineEditorSheet` | 有预置色/粗细档位 |
| 抠图（对选中图片） | 精修条“抠图” | `use-selected-image-cutout` + 远端 `requestSelectedImageCutout` | 正常可用；结果确认后替换原图 |
| 保存/离开确认 | header/离开 sheet | `saveNow` + 离开确认 | |
| 360° 预览 | 右上角 | 三次 `captureRef` → Preview Session → `/design-preview` | 见缺陷清单 |
| 提交制作 | 底部 | `submitDraft` + 必填校验 | 提交 ≠ 下单 |

**已下线但代码保留（不在本次重开）**：抠图图库面板 `DiyCutoutPanel`（被 `HIDDEN_DIY_TOOL_KEYS` 挡死，入口不可达）。

## 5. 业务不变量（重构不得破坏）

1. 编辑器“提交制作”只保存/导出草稿，不创建也不支付订单。
2. 我的设计 = 已支付订单关联的草稿；`pending-payment` 订单不进入我的设计。
3. 未选效果不能进入材质；产品选择或编辑变更必须使过期 preview/print 失效。
4. 单层必须导出 `printImg1`；双层必须导出 `printImg1` + `printImg2`。
5. 图层数组自底向顶是唯一排序，不保存冲突 `zIndex`。
6. 预览/导出必须从同步草稿引用锁定最新快照，不能读取过期 render 闭包。
7. Preview Session 仅内存；路由只传 draftId/model/brand 等轻量参数。
8. 编辑区可视遮罩、超界透明预览、最终导出裁剪是三套不同职责，不能合并成一个 `overflow:hidden`。
9. 不同机型边界通过线稿 Alpha + 内侧几何裁切，不能写死统一圆角。
10. 图片导入只接受静态图（GIF/动画 WebP 在选图后拦截）。
11. 双层步骤 2 不能选中/编辑步骤 1 图层；跨场景由 activeScene 决定。
12. 隐藏导出画布必须是编辑区裁剪容器的兄弟节点；提交确认 Sheet 完全关闭后才能原生截图。

## 6. iOS / Android 平台差异（全部需要收敛）

平台实现收敛是内部重构目标，不是用户可见行为变更。下列差异可以由新实现统一，但页面样式、触摸命中、拖动/缩放/旋转/翻转结果、越界预览和导出结果必须分别在 iOS 与 Android 上对照旧版人工验收；任一项不一致都不能视为“已收敛”。

| 差异点 | iOS / 非 Android | Android |
| --- | --- | --- |
| 图层绘制宿主 | `MaskedView` + `DiyCanvasElement`（RN Image） | `DiyCanvasSvgLayers`（react-native-svg） |
| 蒙版/裁切 | `maskElement` + `MaskedView` | SVG clipPath + 内侧几何裁切 |
| 命中 | 图层节点自带命中 | 常驻 Pressable 命中层（`androidHitTargetElements`） |
| 翻转 | 直接镜像渲染 | 先按真实 PNG 生成翻转变体并缓存 |
| 越界预览 | 单独浮层渲染 | 由 SVG 反向内圆角遮罩承载 |
| 动图 | SDWebImage 取首帧，不崩 | Fresco 多帧解码 null Bitmap → 崩溃，必须拦截 |
| 导出重试 | `SAVE_EXPORT_MAX_ATTEMPTS = 2` | `3` |
| 越界选中元素 30% 预览 | 有 | 有（实现路径不同） |

## 7. 缺陷 / 已知限制清单（本次重构应一并解决）

| # | 问题 | 归属 | 来源 | 建议 |
| --- | --- | --- | --- | --- |
| D1 | 双层 DIY 预览未按当前编辑场景选择图层（背景/前景内容混显） | 预览组装层 | `preview-latency.md` 第 5 节 | 预览会话显式接收 activeScene |
| D2 | 点 360° 预览跳转慢：跳转前三次串行 `captureRef`（双层实测 7.5s / 总 8.8s） | 导出与路由时序 | `preview-latency.md` | 纹理与印刷解耦 + 先进入带 Loading 的预览页 |
| D3 | 预览准备期间其他编辑按钮仍可点击，可能连续跳页 | 页面交互锁 | 同上 | 页面级交互锁 + 请求 token |
| D4 | 导出必须等待全部 PNG 翻转变体就绪，否则截旧图 | 导出快照 | `docs/项目说明文档.md` | 导出前 await 快照所需全部变体 |
| D5 | 动图输入（GIF/动画 WebP）在 Android 崩溃 | 选图入口 | `preview-latency.md` 第 5 节 | 保留文件头拦截 |
| D6 | 当前图层预算为 24 个（背景+前景共享），超限拒绝新增 | 编辑状态机 | `features/diy-editor/constants.ts` | 已确认的重构目标为 20 个；新增、复制与裁剪回写统一由领域命令层校验，第 20 个允许写入，第 21 个拒绝并提示 |
| D7 | 元素可越界 `DIY_MAX_ELEMENT_SCALE = 3`、`DIY_IMAGE_OVERFLOW_RATIO = 1.2` | 画布 | constants | 保持，统一两端 |
| D8 | 单层主图存 foreground、双层存 background，双场景映射易错 | 领域模型 | 代码 | 目标结构显式表达该映射 |

## 8. 死代码清单（重构中删除）

### 8.1 贴纸功能（全链路已无入口，按决策删除）

- 类型：`DiyStickerElement`、`DiyStickerPreset`、`DiyElementType` 中的 `'sticker'`、`DiyToolKey` 中的 `'sticker'`。
- 领域：`features/diy-editor/sticker-repository.ts`（**全仓库零引用**）、`use-diy-editor.addStickerElement`、`utils.createStickerElement`。
- UI：`diy-editor-panels.tsx` 的 `DiyStickerPanel`、`diy-editor-icons.tsx` 的 `DiyToolbarStickerIcon`、常量 `DIY_DEFAULT_STICKER_FONT_SIZE` / `DIY_TOOL_LABELS.sticker`。
- 渲染：`diy-canvas-element.tsx` / `diy-canvas-svg-layers.tsx` 中的 sticker 分支。

### 8.2 旧工具栏与旧面板（被精修态取代）

- `components/diy-editor/diy-editor-toolbar.tsx`（**零引用**，仅开放 image/layers）
- `components/diy-editor/diy-editor-header.tsx`、`diy-editor-footer.tsx`、`diy-editor-selection-actions.tsx`、`diy-editor-preview-modal.tsx`、`diy-editor-submit-confirm-modal.tsx`（均零引用）
- `diy-editor-panels.tsx` 内 `DiyTextPanel`、`DiyStickerPanel`、`DiyCutoutGuideSheet`（零引用）

### 8.3 其余零引用模块

- `features/diy-editor/cutout-outline.ts`？（**在用**：被 `components/diy-editor/diy-cutout-outline.tsx` 使用，保留）
- `features/diy-editor/png-alpha-decoder.ts`（在用：被 `cutout-outline` / `line-art-inner-clip` 使用，保留）
- `features/diy-editor/line-art-inner-clip-detection.ts`（在用：被 `line-art-inner-clip` 使用，保留）

> 结论：真正的零引用模块只有 `sticker-repository.ts` 与上述 5 个 UI 文件 + 3 个面板导出。

## 9. 与现有文档的冲突（需修正）

当前 `docs/项目说明文档.md` 第 263 行与第 331 行称“当前产品 UI 只开放‘图片’和‘图层’……抠图、文字、贴纸被 `HIDDEN_DIY_TOOL_KEYS` 和工具栏配置隐藏”。**该描述与代码不符**：

- 真实入口是工作区内的精修工具条（缩放/旋转/抠图/描边/文字），不是 `DiyEditorToolbar`；
- `HIDDEN_DIY_TOOL_KEYS = {cutout, sticker}` 只作用于底部面板体系的 `handlePressTool` 分支；
- 文字与抠图通过精修条可直接使用，贴纸已完全无入口。

重构落地时需同步修正该段落与 `.codex/skills/keaiji-change-guard/SKILL.md` 中“cutout/text/sticker 当前 UI 有意隐藏”的表述（该技能文档的约束仍应遵守：改动这些入口需完整回归）。

## 10. 外部消费面（重构边界）

DIY 领域被以下**非 DIY 目录**消费，重构时需保持这些接口或同步调用方：

| 消费方 | 依赖的 DIY 接口 |
| --- | --- |
| `features/device/supported-device-draft.ts` | `createDiyDraft`、`setActiveDiyDraftId`、`DiyDraftColorVariant` |
| `features/order/repository.ts` | `loadDiyDraft`、`saveDiyDraft`、`backfillDiyDraftCatalogIdentity`、`DiyDraft`/`DiyCraftMode` |
| `features/factory-composite/index.ts` | `loadDiyDraft`、`saveDiyDraft`、`DiyDraft` |
| `features/app-cache/repository.ts` | `clearAllDiyDrafts` |
| `components/screens/craft/select-craft-screen.tsx` | 当前使用 `loadDiyDraft`、`buildDiyPreviewTextures`、`createPreviewSession`、`DiyDraft` 类型及预览图层判断辅助函数 |
| `components/screens/craft/select-device-model-screen.tsx` | `features/diy-editor/repository` 的草稿创建接口 |
| `components/screens/order/order-confirm-screen.tsx` | `loadDiyDraft` |
| `components/screens/craft/design-preview-screen.tsx` | `preview-session`、`features/case-3d/texture-session` |
| `components/screens/craft/effect-model-preview-screen.tsx` / `material-model-preview-screen.tsx` | `resolveDiyDraftSession` |
| `components/home/home-entry-overlay.tsx` | `DiyDraft` 类型 |
| `components/select/select-options.ts` | `DiyCraftMode` 类型 |

**约束**：重构可在 DIY 内部自由重组，但对外必须保留等价入口；`features/order`、`features/factory-composite` 本轮不改（只保证 DIY 输出契约不变）。

## 11. 现状可复用资产（不要重写）

- `crop-utils.ts`：裁剪几何（可保留，补单测）。
- `line-art-inner-clip*.ts` + `png-alpha-decoder.ts`：线稿 Alpha 内侧裁切（机型边界识别，价值高）。
- `cutout-outline.ts`：抠图轮廓解析。
- `font-repository.ts`：远端字体缓存与变体。
- `image-format.ts`：动图判定（**已带 `image-format.test.mjs` 单测**）。
- `flipped-image-cache.ts`：翻转 PNG 变体缓存（Android 必需）。
- `catalog-identity.ts`：机型身份回填（被订单仓储消费）。
