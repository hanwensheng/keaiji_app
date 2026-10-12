# DIY 目标架构与拆分方案

> 原则：旧版 UI 与操作是不可变验收基线；`DiyDocument` 是唯一可编辑事实；渲染器是唯一绘制/命中实现；导出只读不可变快照；页面只做编排。
> 依据：`current-state.md` 的现状事实与 `README.md` 的决策摘要。

本目标架构描述的是目录与职责重构，不是 UI 重设计。新页面允许直接迁移旧版样式和布局；最终的新逻辑、状态、接口和跨平台画布实现不得反向依赖旧目录。2026-10-10 用户确认页面优先迁移，过渡期允许复用旧 Hook、仓储、画布及 workspace，并逐页接入正式路由；临时依赖与切回方式记录于 ui-operation-steps.md。

每个 DIY 页面目录必须完整保留 `index.tsx`、`index.logic.ts`、`index.api.ts`、`index.type.ts` 与 `components/`。即使当前没有远端请求，也保留 `index.api.ts` 作为页面接口边界；领域层 `features/diy/` 不套用该页面模板。

## 1. 目标分层

```text
app/diy-editor.tsx, app/diy-image-crop.tsx, app/design-preview.tsx   ← 薄路由（保持不变）
  │
components/screens/craft/diy/                                        ← 页面编排层（新）
  ├─ index.tsx / index.logic.ts / index.api.ts / index.type.ts / components/
  ├─ workspace/
  │    index.tsx / index.logic.ts / index.api.ts / index.type.ts
  │    export/use-diy-export.ts        离屏截图队列与生命周期（S6-A 已归档）
  │    components/                    旧版布局、工具栏、弹层和画布局部 UI
  ├─ image-crop/
  │    index.tsx / index.logic.ts / index.api.ts / index.type.ts / components/
  ├─ design-preview/
  │    index.tsx / index.logic.ts / index.api.ts / index.type.ts / components/
  └─ canvas/diy-canvas-hit-area.tsx   统一命中接线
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
- 目标：`workspace/index.tsx` 只组合旧版 UI；`index.logic.ts` 承担状态与编排；`index.api.ts` 承担接口调用与 DTO 映射；`index.type.ts` 声明契约；`export/use-diy-export.ts` 管理离屏截图；`components/` 承载局部视图与弹层。
- 验收信号：职责边界清晰，逻辑层不包含 JSX，接口层不持有 UI 状态；新页面不 import 旧 workspace，但 UI 与操作逐项保持旧版一致。

### 2.2 把 2135 行的 use-diy-editor 拆成状态机 + 命令

- 现状：图层、文字、抠图、描边、undo/redo、保存、提交混在一个 hook，`setDraft` 与 `draftRef` 手动同步。
- 目标：编辑命令全部落到 `features/diy/document/commands.ts` 纯函数；hook 只负责 `dispatch(command)`、history 与持久化触发。
- 收益：命令可单测；undo/redo 与持久化不再依赖页面闭包。

### 2.3 把 2203 行的 repository 拆成 storage / assets / cutout-library

- 现状：草稿文件、索引、素材复制、裁剪写盘、抠图请求、远端库同步在一个文件。
- 目标：storage（索引与文件）、assets（素材与派生图）、cutout-library（远端同步）三段；对外仍由 `features/diy/draft/index.ts`（经 `features/diy/index.ts`）统一导出，保持外部消费方调用点不变。

### 2.4 画布统一到单一 svg 渲染器

- 目标是以**一份** `react-native-svg` 绘制 + 一份命中层（`canvas/diy-canvas-hit-area.tsx`，RNGH 手势，可降级 `fallback`）替换 iOS 的 `MaskedView` 分支与 Android 的「常驻 Pressable 命中层」双实现。旧分支只能在双端人工确认旧版 UI、手势、命中、越界显示、导出结果与稳定性均未回归后删除。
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
- 旧代码删除作为独立提交执行，便于回滚。删除前必须同时满足：四种样本双端人工 UI/功能验收、所有旧消费者 import 迁移、订单/工厂输出契约检查、保存/预览/返回/重开回归。完整删除清单与阶段划分见 `implementation-guide.md` 第 3、4 节。
- `features/diy-editor/` 与 `components/diy-editor/` 的有效能力必须完整迁入新领域层和对应页面 `components/`；最终结果不是旧模块外再包一层目录。门禁通过后删除旧目录、旧 workspace 和旧 screen，不保留旧路径 re-export 或兼容转发层。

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
