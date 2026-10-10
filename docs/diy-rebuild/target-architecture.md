# DIY 目标架构与拆分方案

> 原则：`DiyDocument` 是唯一可编辑事实；渲染器是唯一绘制/命中实现；导出只读不可变快照；页面只做编排。
> 依据：`current-state.md` 的现状事实与 `README.md` 的决策摘要。

## 1. 目标分层

```text
app/diy-editor.tsx, app/diy-image-crop.tsx, app/design-preview.tsx   ← 薄路由（保持不变）
  │
components/screens/craft/diy/                                        ← 页面编排层（新）
  ├─ diy-editor-screen.tsx            解析路由参数、挂载工作区
  ├─ diy-image-crop-screen.tsx        裁剪页（由 craft/diy-image-crop-screen.tsx 迁入）
  ├─ use-diy-workspace.ts             总览/精调态切换、离开保护、保存编排
  ├─ use-diy-export.ts                导出/提交编排 + 页面级交互锁 + 请求 token
  ├─ views/                           diy-overview-view / diy-fine-editor-view / fine-editor-toolbar
  ├─ sheets/                          图片、抠图结果、文字键盘/字体/颜色、描边、图层、离开确认
  ├─ dialogs/                         抠图进度/结果、缺前景确认
  └─ canvas/                          画布与可视化组件
       ├─ diy-canvas.tsx             可见画布薄壳：布局 + 事件接线
       ├─ diy-canvas-renderer.tsx    唯一绘制实现（react-native-svg）
       ├─ diy-canvas-hit-area.tsx    唯一命中实现（RNGH 手势，可降级）
       ├─ diy-canvas-selection-overlay.tsx / diy-canvas-element.tsx / diy-canvas-svg-layers.tsx
       ├─ diy-cutout-outline.tsx
       └─ diy-editor-ruler.tsx / diy-editor-opacity-slider.tsx
  │
features/diy/                                                        ← 领域层（新，统一入口）
  ├─ index.ts                         对外统一导出（与原函数同名同签名）
  ├─ document/                        唯一可编辑事实
  │    types.ts / commands.ts / history.ts / queries.ts / validate.ts / constants.ts
  ├─ draft/                           持久化（由 repository 拆出）
  │    index.ts / storage.ts / assets.ts / cutout-library.ts
  ├─ export/                          导出
  │    snapshot.ts / plan.ts / run.ts
  ├─ preview/                         360° 预览
  │    session.ts / textures.ts / use-diy-preview-entry.ts
  └─ image/                           图片处理工具（保留归位）
       crop-utils.ts / image-format.ts / flipped-image-cache.ts
       line-art-inner-clip*.ts / png-alpha-decoder.ts / cutout-outline.ts
       font-repository.ts / font-variation.ts
```

## 2. 关键拆分动作

### 2.1 把 3315 行的 workspace 拆成编排 + 视图 + hooks

- 现状：一份组件里同时承担总览态、精调态、导出、导航、离开确认、交互锁、日志。
- 目标：`use-diy-workspace`（态与编排）、`use-diy-export`（导出与提交）、`diy-editor-overview-view` / `diy-fine-editor-view`（纯视图）、`sheets/` + `dialogs/`（弹层），workspace 文件只剩组合。
- 验收信号：单个文件 ≤ 400 行，编排 hook 不直接包含 JSX。

### 2.2 把 2135 行的 use-diy-editor 拆成状态机 + 命令

- 现状：图层、文字、抠图、描边、undo/redo、保存、提交混在一个 hook，`setDraft` 与 `draftRef` 手动同步。
- 目标：编辑命令全部落到 `features/diy/document/commands.ts` 纯函数；hook 只负责 `dispatch(command)`、history 与持久化触发。
- 收益：命令可单测；undo/redo 与持久化不再依赖页面闭包。

### 2.3 把 2203 行的 repository 拆成 storage / assets / cutout-library

- 现状：草稿文件、索引、素材复制、裁剪写盘、抠图请求、远端库同步在一个文件。
- 目标：storage（索引与文件）、assets（素材与派生图）、cutout-library（远端同步）三段；对外仍由 `features/diy/draft/index.ts`（经 `features/diy/index.ts`）统一导出，保持外部消费方调用点不变。

### 2.4 画布统一到单一 svg 渲染器

- 删除 iOS 的 `MaskedView` 分支与 Android 的「常驻 Pressable 命中层」双实现，改为**一份** `react-native-svg` 绘制 + 一份命中层（`canvas/diy-canvas-hit-area.tsx`，RNGH 手势，可降级 `fallback`），两端共用。
- 蒙版/内侧裁切、越界预览、翻转渲染、抠图轮廓全部走同一渲染器参数，不再 `Platform.OS` 分支决定草稿或导出规则。
- 平台差异只允许保留在两处：**翻转变体缓存是否必需**（保留 `flipped-image-cache`）与**导出重试次数**（配置化）。
- 风险点见 `plan-and-estimate.md` 第 4 节（Fabric 首次命中、图片解码、导出裁剪、低端机性能）。

### 2.5 导出从「页面闭包」变为「快照 + 计划」

- `snapshot.ts` 输入 `DiyDocument`，输出不可变 `ExportSnapshot`（含渲染所需元素、变换、翻转变体 key）。
- `plan.ts` 决定单层/双层需要哪些图（`composite` / `background` / `foreground`）以及必须就绪的变体集合。
- `run.ts` 负责等待就绪、执行 `captureRef`、失败重试与释放提交态；**导出不得读取页面 render 闭包**。

### 2.6 预览会话显式携带 activeScene

- `features/diy/preview/`（经 `use-diy-preview-entry.ts` 统一入口）接收 `activeScene`：
  - `background` → 只传背景导出纹理；
  - `foreground` → 传背景 + 前景导出纹理；
  - 本期 DIY 草稿入口中，首页/工艺工作台不传 `activeScene`，展示完整合成。
- 修复 D1，同时把 D2/D3 的时序与交互锁一并落到 `use-diy-export`；纹理分辨率与印刷图解耦见 `preview-latency.md` 与 `implementation-guide.md` 第 5.2 节。

### 2.7 删除清单

按 `current-state.md` 第 8 节执行：贴纸全链路、`diy-editor-toolbar/header/footer/selection-actions/preview-modal/submit-confirm-modal`、`diy-editor-panels.tsx` 内 `DiyTextPanel`/`DiyStickerPanel`/`DiyCutoutGuideSheet`。

### 2.8 并行策略（重构期保留旧代码）

- 新实现全部落在 `components/screens/craft/diy/` 与 `features/diy/`；旧 `components/diy-editor/`、`features/diy-editor/` 与相关 screens **在重构期保留**，便于新旧功能对比。
- 切换点：改 `components/screens/craft/index.ts` 的导出来源，三个薄路由与 `app/_layout.tsx` 的路由声明不变。
- P0 先冻结旧实现的 JSON、素材、导出图与录像；新旧对照使用这批固定样本在独立工作树、构建或受控测试入口中分别执行，不依赖 schema v3 清空后的本机旧草稿。
- P7 前将所有当前消费者从 `features/diy-editor/**` 迁移到 `features/diy`；不保留旧路径 re-export，迁移只允许改 import，不改变订单、工厂图、设备、缓存和选品的业务语义。
- 旧代码删除作为独立提交执行，便于回滚。完整删除清单与阶段划分见 `implementation-guide.md` 第 3、4 节。

## 3. 依赖方向（必须单向）

```text
app → components/screens/craft/diy → features/diy → api/utils/constants
```

- `features/diy/document` 不得依赖 React、页面或路由。
- `features/diy/export` 只读 document 快照，不依赖页面。
- 页面层不得再出现 `Platform.OS` 决定草稿结构或导出规则的判断（渲染器内部允许保留必要的平台适配）。

## 4. 兼容与迁移

- 新 `schemaVersion`（v3）首次初始化时，沿用 `ensureCurrentDiyDraftSchema` 的**版本变化即清空旧草稿**策略：清理 `diy-drafts/`、DIY 索引和激活草稿 key，成功后才写入新版本号；清理失败不得写入版本号，以便下次重试。账号、订单、模型与公共资源缓存不受影响。
- 不兼容旧 App 版本、旧草稿或降级安装后的数据；这是对「覆盖安装不丢草稿」的有意取舍，必须在发布说明与 `verification.md` 中标注。
- 对外函数保持同名同签名，但当前消费者必须迁移到 `features/diy` 新入口；不以保留旧目录或转发层规避迁移。
