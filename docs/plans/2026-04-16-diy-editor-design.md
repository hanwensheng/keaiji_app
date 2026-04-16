# DIY 图片编辑区完整技术方案

## 1. 背景与目标

本方案面向壳爱记 App 的「手机工艺界面 -> 第三步 选择图案 -> DIY 图片编辑区」链路，目标是在 **Expo Router + React Native** 体系下实现一个可本地保存、可回填编辑、可导出预览的 **多元素手机壳画布编辑系统**。

本次方案以 App 为主，不优先走 WebView 编辑器嵌入路线。设计稿来源如下：

- [图片diy区.jsx](D:/suda/keaiji_app_hui/design/figma-exports/图片diy区.jsx)
- [图片diy区.svg](D:/suda/keaiji_app_hui/design/figma-exports/图片diy区.svg)
- [图片功能.svg](D:/suda/keaiji_app_hui/design/pr/图片功能.svg)
- [抠图功能.svg](D:/suda/keaiji_app_hui/design/pr/抠图功能.svg)
- [文字功能.svg](D:/suda/keaiji_app_hui/design/pr/文字功能.svg)
- [贴纸功能.svg](D:/suda/keaiji_app_hui/design/pr/贴纸功能.svg)
- [图层功能.svg](D:/suda/keaiji_app_hui/design/pr/图层功能.svg)

DIY 区不是普通裁剪页，而是完整的多元素编辑器，至少包含：

- 背景图 / 前景图 双阶段编辑
- 图片导入
- 抠图结果入画布
- 文字、贴纸、图片都作为独立元素进入画布
- 元素选中态边框与操作手柄
- 拖拽、缩放、旋转、切换选中对象
- 图层升降、删除、复制
- 撤销 / 重做
- 本地自动保存
- 回填编辑
- 导出预览图与提交设计

---

## 2. 方案假设

为避免设计与实现脱节，先明确默认假设：

1. 当前阶段以 **单人单设备本地草稿** 为主，不做云端多端同步。
2. 手机壳设计以 **一个 Draft（草稿）** 为核心对象，手机型号、工艺、材质、DIY 画布内容都归属于同一个草稿。
3. 进入 DIY 编辑区后，图片、文字、贴纸、抠图结果都视为 **独立 Canvas Element**。
4. 当前优先支持 **单选中元素**，不做多选框选。
5. 撤销 / 重做只要求 **编辑会话内有效**，App 重启后恢复到最近一次自动保存快照即可，不强制恢复完整历史栈。
6. 本地 JSON 需要长期可演进，因此必须带 `schemaVersion`。
7. 导入图片后必须复制到应用沙盒目录，不能直接长期依赖系统相册 URI。
8. 抠图功能在架构上预留为一个独立能力层，前期可接服务端，后期可替换为端侧模型。

---

## 3. 需求拆解

### 3.1 功能需求

- 从手机工艺页点击第三步「选择图案」进入 DIY 编辑区页面
- 顶部支持返回、背景图/前景图步骤切换、右上角功能按钮
- 中部显示手机壳预览区域与设计区域蒙版
- 左侧支持背景图透明度滑杆
- 底部支持五类工具：
  - 图片
  - 抠图
  - 文字
  - 贴纸
  - 图层
- 画布元素支持：
  - 新增
  - 选中
  - 取消选中
  - 拖拽
  - 缩放
  - 旋转
  - 删除
  - 复制
  - 层级调整
- 底部支持：
  - 预览
  - 提交设计
- 编辑结果本地持久化
- 返回手机工艺页后可显示第三步已完成态
- 再次进入时可回填上次编辑内容继续编辑

### 3.2 非功能需求

- 画布基础交互目标：中端机拖拽/缩放尽量接近 60fps
- 自动保存延迟：编辑后 300ms 到 800ms debounce
- 重新打开草稿恢复时间：理想 < 500ms
- 导出预览：理想 < 2s
- 数据安全：应用异常退出后至少保留最近一次自动保存状态
- 可维护性：页面 UI、编辑状态、持久化、导出管线分层清晰

### 3.3 Expo 官方能力约束（SDK 54）

当前项目是 `Expo SDK 54`，DIY 编辑区必须按 Expo 官方文档来设计权限和文件存储。

官方参考：

- [Expo Image Picker](https://docs.expo.dev/versions/v54.0.0/sdk/imagepicker/)
- [Expo Media Library](https://docs.expo.dev/versions/v54.0.0/sdk/media-library/)
- [Expo File System](https://docs.expo.dev/versions/v54.0.0/sdk/filesystem/)

关键结论如下：

- **选图导入优先走 `expo-image-picker` 的系统选择器**
- Expo 文档明确说明：**启动系统图片库选择器本身不一定需要提前申请媒体库权限**
- 因此 Phase 1 不建议在 DIY 页面一打开就抢先弹相册权限
- 如果后续要做 **自定义相册网格 / 媒体库分页 / 最近照片列表 / 保存到系统相册**，再单独引入 `expo-media-library`
- Android 13+ 若使用媒体库权限，应只申请 `photo` 粒度，不默认申请 `video`、`audio`
- Android 14+ 与 iOS 都存在 **limited access**（有限照片访问）场景，需要预留二次补授权入口
- `expo-image-picker` 默认会带上 Android 录音权限说明；如果 DIY 区不做视频录制音频，应在 config plugin 中把 `microphonePermission` 设为 `false`
- `expo-file-system` 在 SDK 54 已提供 `File / Directory / Paths` 新 API，新代码应优先基于它设计，不再把旧版 `copyAsync` 当主方案

---

## 4. 技术路线对比

### 方案 A：WebView + Fabric / Konva

优点：

- 多元素画布、手柄、层级能力成熟
- 原型速度快
- 图片/文字/贴纸/导出逻辑偏现成

缺点：

- 不属于 React Native 原生页面
- 与 Expo 路由、手势、原生弹层、文件系统桥接复杂
- 设计稿 100% 还原成本高
- 后续相册权限、导出、性能、崩溃定位都会更分裂

### 方案 B：React Native 原生编辑器（推荐）

建议组合：

- `@shopify/react-native-skia`
- `react-native-gesture-handler`
- `react-native-reanimated`
- `expo-image-picker`
- `expo-media-library`（仅在需要保存到系统相册或自定义媒体库时引入）
- `expo-image-manipulator`
- `expo-file-system`
- `zustand`

优点：

- 与现有 App 架构一致
- UI 可完全贴合设计稿
- 页面、弹层、导航、状态、本地存储统一
- 后续接提交接口、订单草稿体系最顺

缺点：

- 不是套库即得
- 需要自己实现选中框、手柄、命中检测、图层系统

### 决策

采用 **方案 B：React Native 原生编辑器**。

原因：

- 你明确说了“我们主要是 app”
- 当前需求是一个手机壳 DIY 专属编辑系统，不是通用图片编辑器
- 你后面还要本地 JSON 持久化、回填编辑、链路串联，原生化路线长期更稳

---

## 5. 总体架构

```mermaid
flowchart TD
    A["选择手机型号"] --> B["手机工艺页（含 tabbar）"]
    B --> C["选择效果页"]
    B --> D["选择材质页"]
    B --> E["DIY 图片编辑区"]

    E --> F["Editor Store（Zustand）"]
    E --> G["Canvas Engine（Skia）"]
    E --> H["Draft Repository"]
    E --> I["Asset Pipeline"]

    H --> J["AsyncStorage 草稿索引"]
    H --> K["FileSystem 草稿 JSON"]
    I --> L["FileSystem 草稿素材目录"]
    G --> M["导出预览图 / 提交图"]

    B --> N["草稿摘要卡片回填"]
    H --> N
```

### 架构分层

1. **Route Layer**
   - 路由入口与返回链路

2. **Page/UI Layer**
   - Figma 对标页面壳、工具栏、面板、按钮、滑杆、弹层

3. **Editor Store Layer**
   - 当前草稿、选中元素、工具状态、历史栈、编辑上下文

4. **Canvas Engine Layer**
   - 画布渲染、命中检测、手柄绘制、变换逻辑

5. **Repository Layer**
   - 草稿 JSON 读写、索引维护、自动保存、版本迁移

6. **Asset Pipeline**
   - 系统选图、图片复制入沙盒、缩略图、导出图、抠图产物、可选的系统相册保存

---

## 6. 页面链路设计

### 6.1 主链路

1. 首页
2. 选择手机型号
3. 手机工艺页
4. 选择效果
5. 选择材质
6. 选择图案
7. 进入 DIY 图片编辑区
8. 编辑完成后返回手机工艺页
9. 手机工艺页显示第三步已完成摘要

### 6.2 路由建议

建议新增页面：

- `app/diy-editor.tsx`

进入参数建议：

- `draftId`
- `entryStep=image`
- `scene=foreground | background`（可选）

推荐入口行为：

- 手机工艺页点击第三步时：
  - 如果当前还没有草稿，则先创建草稿
  - 再跳转 `diy-editor`

### 6.3 草稿主键策略

整个定制链路不要再继续依赖零散路由参数来传效果/材质/图片状态，而是改成 **Draft-First**：

- 选择型号时创建 `draftId`
- 选择效果、选择材质、DIY 编辑区都围绕同一个 `draftId` 工作
- 手机工艺页展示的是该 `draftId` 的摘要状态

这样后续：

- 删除设计
- 返回继续编辑
- 提交订单前回看
- 草稿列表扩展

都会简单很多。

---

## 7. 推荐目录结构

建议新建一个独立功能域：

```text
app/
  diy-editor.tsx

components/
  diy-editor/
    diy-editor-screen.tsx
    diy-editor-header.tsx
    diy-editor-canvas.tsx
    diy-editor-toolbar.tsx
    diy-editor-footer.tsx
    diy-editor-opacity-slider.tsx
    diy-editor-selection-overlay.tsx
    diy-editor-context-actions.tsx
    panels/
      image-panel.tsx
      cutout-panel.tsx
      text-panel.tsx
      sticker-panel.tsx
      layers-panel.tsx

features/
  diy-editor/
    store/
      editor-store.ts
      editor-selectors.ts
      history.ts
    types/
      draft.ts
      template.ts
      element.ts
      ui.ts
    repo/
      draft-repository.ts
      draft-storage.ts
      draft-migrations.ts
    services/
      asset-service.ts
      export-service.ts
      cutout-service.ts
      preview-service.ts
    utils/
      geometry.ts
      hit-test.ts
      z-index.ts
      transform.ts
      text-layout.ts
```

---

## 8. 数据模型设计

本项目的核心不是“页面状态”，而是“草稿文档”。

### 8.1 顶层草稿结构

```ts
export interface DesignDraft {
  schemaVersion: number;
  draftId: string;
  createdAt: string;
  updatedAt: string;
  status: 'editing' | 'ready' | 'submitted';
  product: ProductSelection;
  editor: EditorDocument;
  summary: DraftSummary;
}
```

### 8.2 商品/工艺信息

```ts
export interface ProductSelection {
  brandKey: string;
  deviceModelId: string;
  deviceModelName: string;
  effectId?: string;
  effectLabel?: string;
  materialId?: string;
  materialLabel?: string;
  materialVariantId?: string;
  materialVariantLabel?: string;
  shellTemplateId: string;
}
```

### 8.3 编辑文档结构

```ts
export interface EditorDocument {
  template: ShellTemplateSnapshot;
  activeScene: 'background' | 'foreground';
  scenes: {
    background: EditorScene;
    foreground: EditorScene;
  };
  viewport: ViewportState;
  exportConfig: ExportConfig;
}
```

### 8.4 场景结构

```ts
export interface EditorScene {
  id: string;
  name: 'background' | 'foreground';
  backgroundOpacity: number;
  elements: CanvasElement[];
}
```

### 8.5 元素基类

```ts
export interface BaseCanvasElement {
  id: string;
  type: 'image' | 'cutout' | 'text' | 'sticker';
  scene: 'background' | 'foreground';
  name?: string;
  locked?: boolean;
  visible?: boolean;
  opacity: number;
  zIndex: number;
  transform: ElementTransform;
  createdAt: string;
  updatedAt: string;
}

export interface ElementTransform {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  flipX?: boolean;
  flipY?: boolean;
}
```

### 8.6 元素细分

```ts
export interface ImageElement extends BaseCanvasElement {
  type: 'image';
  assetId: string;
  contentMode: 'cover' | 'contain';
}

export interface CutoutElement extends BaseCanvasElement {
  type: 'cutout';
  sourceAssetId: string;
  cutoutAssetId: string;
  maskMeta?: {
    model?: string;
    threshold?: number;
  };
}

export interface StickerElement extends BaseCanvasElement {
  type: 'sticker';
  assetId: string;
  stickerPackId?: string;
}

export interface TextElement extends BaseCanvasElement {
  type: 'text';
  text: string;
  style: {
    color: string;
    fontSize: number;
    fontFamily?: string;
    fontWeight?: '400' | '500' | '600' | '700';
    letterSpacing?: number;
    lineHeight?: number;
    align?: 'left' | 'center' | 'right';
    strokeColor?: string;
    strokeWidth?: number;
    shadow?: {
      color: string;
      blur: number;
      offsetX: number;
      offsetY: number;
    };
  };
}

export type CanvasElement =
  | ImageElement
  | CutoutElement
  | StickerElement
  | TextElement;
```

### 8.7 资产结构

```ts
export interface DraftAsset {
  id: string;
  kind: 'image' | 'cutout' | 'sticker' | 'preview' | 'export';
  localUri: string;
  fileName: string;
  mimeType?: string;
  width?: number;
  height?: number;
  size?: number;
  source?: 'picker' | 'camera' | 'generated' | 'bundle' | 'remote';
  createdAt: string;
}
```

### 8.8 摘要结构

```ts
export interface DraftSummary {
  coverPreviewUri?: string;
  hasEffectSelection: boolean;
  hasMaterialSelection: boolean;
  hasEditorContent: boolean;
  hasBackgroundContent: boolean;
  hasForegroundContent: boolean;
  lastEditedScene: 'background' | 'foreground';
}
```

---

## 9. 画布坐标系统设计

### 9.1 为什么不能直接存屏幕坐标

如果直接把元素在手机屏幕上的 `left/top/width/height` 存进 JSON，会导致：

- 换设备比例不一致
- 横竖屏无法适配
- 导出高分辨率图片时位置不准
- 换手机壳模板后元素错位

### 9.2 推荐方案：设计区逻辑坐标

每个手机壳模板定义一个 **designArea**：

```ts
export interface ShellTemplateSnapshot {
  templateId: string;
  modelId: string;
  canvasWidth: number;
  canvasHeight: number;
  designArea: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  maskUri: string;
  frameUri?: string;
  cameraHoleMaskUri?: string;
}
```

元素所有坐标都存储在 `designArea` 逻辑坐标系内。页面展示时再映射到实际屏幕像素。

这样可以保证：

- 本地持久化稳定
- 导出稳定
- 后续换模板时可迁移

---

## 10. 本地持久化方案

### 10.1 存储分层

推荐采用：

- **AsyncStorage**：只存草稿索引、最近编辑草稿 ID、轻量摘要
- **expo-file-system**：存完整草稿 JSON、导入图片、抠图结果、预览图、导出图

### 10.2 目录结构

建议目录：

```text
Paths.document/
  drafts/
    index.json
    <draftId>/
      draft.json
      preview.png
      export.png
      assets/
        source-001.jpg
        source-002.png
        cutout-001.png
        sticker-001.png
```

### 10.3 存储 Key 约定

```ts
const DRAFT_INDEX_KEY = 'keaiji:drafts:index';
const LAST_OPENED_DRAFT_KEY = 'keaiji:drafts:last-opened';
```

### 10.4 自动保存策略

- 所有编辑操作写入 Zustand store
- store 变更后 300ms ~ 800ms debounce
- 序列化当前 `DesignDraft`
- 写入 `draft.json`
- 同步刷新 `DraftSummary`

### 10.5 为什么不建议把完整 JSON 直接塞 AsyncStorage

原因：

- 长文本、图层多时 JSON 容量增长很快
- AsyncStorage 更适合 key-value 小对象
- 素材 URI、预览图、导出图本身就需要 FileSystem

### 10.6 导入图片必须复制入沙盒

这是本方案最重要的稳定性要求之一。

原因：

- 相册返回的临时 URI 在不同设备/系统上不一定长期可用
- 权限变化后原 URI 可能失效
- 回填编辑要求几天后再打开仍然可用

所以导入流程必须是：

1. `expo-image-picker` 选图
2. 拿到临时 URI
3. 使用 `expo-file-system` 新 API 复制到 `drafts/<draftId>/assets/`
4. 生成 `DraftAsset`
5. 元素只引用沙盒内 `assetId`

### 10.7 权限分层策略

为了兼顾体验、合规和实现复杂度，DIY 区权限策略建议固定如下：

#### A. 选图导入

- 默认不在页面加载时预申请相册权限
- 用户点击「图片」后直接拉起 `expo-image-picker`
- 成功选图后立刻复制到沙盒
- 这是 Phase 1 的默认做法

#### B. 保存到系统相册

- 只在用户点击「保存到相册」时才触发权限流程
- 如果接入 `expo-media-library`，优先按“写入导向”设计，不默认申请全量读取
- iOS 必须补 `NSPhotoLibraryAddUsageDescription`

#### C. 自定义媒体库浏览

- 只有当产品明确要做“最近图片”“相册页”“素材瀑布流”时，才引入 `expo-media-library`
- Android 13+ 只申请 `photo`
- Android 14+ / iOS limited access 需要提供“补充更多照片权限”的入口

### 10.8 Expo App 配置建议

当前项目已经启用了 Expo plugins，DIY 编辑区落地时建议补这段配置：

```json
{
  "expo": {
    "plugins": [
      [
        "expo-image-picker",
        {
          "photosPermission": "用于从相册选择图片进行手机壳 DIY 设计",
          "cameraPermission": "用于拍照导入图片进行手机壳 DIY 设计",
          "microphonePermission": false
        }
      ],
      [
        "expo-media-library",
        {
          "photosPermission": "用于读取你授权的照片素材",
          "savePhotosPermission": "用于将设计结果保存到系统相册",
          "granularPermissions": ["photo"]
        }
      ]
    ]
  }
}
```

注意：

- `expo-media-library` 不是 Phase 1 硬依赖
- 如果第一阶段只做“系统选图 + 本地草稿 + 导出到 App 沙盒”，可以先不上
- 但架构和文案位要先预留

---

## 11. 编辑状态与 UI 状态

持久化的数据和 UI 临时状态要拆开。

### 11.1 持久化状态

- `DesignDraft`
- `elements`
- `assets`
- `product`
- `backgroundOpacity`
- `lastEditedScene`

### 11.2 非持久化状态

```ts
export interface EditorUiState {
  selectedElementId?: string;
  activeTool: 'image' | 'cutout' | 'text' | 'sticker' | 'layers' | null;
  isDragging: boolean;
  isTransforming: boolean;
  hoveredHandle?: ResizeHandleType | 'rotate';
  showContextActions: boolean;
  isDirty: boolean;
}
```

不建议持久化：

- 当前选中元素
- 当前拖拽中状态
- 当前手柄状态
- 撤销栈 / 重做栈

原因是它们恢复成本高、收益低，且容易出现无效 UI。

---

## 12. 画布渲染与交互设计

### 12.1 推荐渲染引擎

采用 `@shopify/react-native-skia`：

- 负责图片、文字、蒙版、框选、辅助线渲染
- 支持高性能绘制与快照导出

### 12.2 推荐交互栈

- `react-native-gesture-handler`
- `react-native-reanimated`

用于实现：

- 单指拖拽
- 双指缩放
- 旋转
- 点击命中选中
- 控制手柄交互

### 12.3 元素选中态

选中元素时显示：

- 边界框
- 四角缩放手柄
- 顶部旋转手柄
- 可选删除快捷点位（后期）

建议 Phase 1 采用：

- 4 角缩放手柄
- 1 个旋转手柄
- 单元素选中

先不做 8 向拉伸，避免复杂度过高。

### 12.4 命中检测

逻辑顺序：

1. 从最高 `zIndex` 往下遍历当前 scene 元素
2. 先判断是否点中控制手柄
3. 再判断是否点中元素边界
4. 命中即设置为 `selectedElementId`

### 12.5 选中后的更多操作

元素被选中后，提供上下文操作：

- 删除
- 复制
- 置顶
- 置底
- 上移一层
- 下移一层
- 锁定 / 解锁

UI 形态建议：

- 画布下方浮动操作条
  或
- 底部工具区切换为当前元素上下文菜单

后者更贴近移动端使用习惯。

---

## 13. 五大工具模块方案

### 13.1 图片功能

职责：

- 打开相册 / 相机
- 导入图片到当前 Scene
- 新增为 `ImageElement`

流程：

1. 选择图片
2. 复制到草稿 assets 目录
3. 根据设计区比例生成初始元素 frame
4. 自动选中新元素
5. 记录历史栈

### 13.2 抠图功能

职责：

- 对导入图片进行背景移除
- 生成透明 PNG
- 作为 `CutoutElement` 入画布

架构建议：

- 前端只负责选择图片、调用抠图服务、接收产物
- 抠图接口层统一为 `cutout-service.ts`
- 抠图结果写入 `assets/`

这样后期可以：

- 先接远端服务
- 再替换为端侧模型

### 13.3 文字功能

职责：

- 新增文本元素
- 编辑文本内容
- 调整颜色、字号、字重、对齐等

建议交互：

- 底部弹出文字编辑面板
- 新建默认文本后直接进入编辑态

### 13.4 贴纸功能

职责：

- 打开贴纸面板
- 选择贴纸进入当前 Scene
- 贴纸作为 `StickerElement`

贴纸资源建议：

- Phase 1 先用本地 bundle 资源
- 后续支持远程贴纸包

### 13.5 图层功能

职责：

- 展示当前 Scene 元素列表
- 支持拖动排序
- 支持显示隐藏
- 支持锁定
- 支持删除

图层面板是本方案中必不可少的，因为你已经明确要求：

- 元素切换选中
- 层级更高 / 更低

---

## 14. 历史栈设计（撤销 / 重做）

### 14.1 设计原则

- 历史栈只存结构化 Draft Snapshot
- 不直接存渲染实例
- 控制最大栈深度，建议 30 到 50

### 14.2 数据结构

```ts
export interface EditorHistoryState {
  undoStack: DesignDraftSnapshot[];
  redoStack: DesignDraftSnapshot[];
}
```

### 14.3 入栈时机

以下操作完成后入栈：

- 新增元素
- 删除元素
- 文本确认修改
- 拖拽结束
- 缩放结束
- 旋转结束
- 图层顺序变更
- 背景透明度调整结束

拖拽过程中不要持续入栈，只在手势结束时入栈。

---

## 15. 回填编辑设计

### 15.1 回填目标

从手机工艺页再次进入 DIY 编辑区时，需要恢复：

- 上次背景图内容
- 上次前景图内容
- 图层顺序
- 文本样式
- 贴纸位置
- 图片位置与缩放
- 背景图透明度
- 最近编辑的 scene

### 15.2 回填流程

1. 进入 `/diy-editor?draftId=xxx`
2. `DraftRepository.load(draftId)`
3. 反序列化 JSON
4. 恢复 Editor Store
5. 渲染 background / foreground Scene
6. 以 `lastEditedScene` 作为默认显示步骤

### 15.3 工艺页摘要回填

手机工艺页第三步卡片建议展示：

- 草稿预览缩略图
- 最近编辑时间
- 文案：已完成图案配置，可返回继续编辑

---

## 16. 导出与提交设计

### 16.1 导出类型

建议至少生成两种图：

1. `preview.png`
   - 给手机工艺页卡片摘要展示
   - 给预览页快速打开

2. `export.png`
   - 高分辨率合成图
   - 用于后续提交设计

### 16.2 导出流程

1. 根据模板拿到 designArea、mask、frame
2. 渲染 background scene
3. 套用手机壳模板蒙版
4. 渲染 foreground scene
5. 合成导出
6. 存到 FileSystem
7. 更新 `DraftSummary.coverPreviewUri`

### 16.3 提交设计

后续提交接口建议上传：

- `draftId`
- `product` 配置
- `export.png`
- `draft.json`

这样服务端既有成品图，也能保留可追溯设计数据。

---

## 17. 状态管理方案

当前项目的效果页 / 材质页还在用路由参数回传，但 DIY 编辑区上来后，这套方式已经不够用了。

### 推荐升级

引入 `zustand` 做局部全局状态：

- `useDraftStore`
- `useEditorStore`

### 推荐职责

#### `useDraftStore`

- 当前草稿 ID
- 草稿摘要
- product 配置信息
- 进入/退出草稿

#### `useEditorStore`

- 当前 Scene 数据
- 当前选中元素
- 当前工具
- 撤销/重做
- 自动保存调度

这样：

- 工艺页、效果页、材质页、DIY 页都围绕同一个 `draftId`
- 不再依赖复杂 `router params`

---

## 18. 依赖建议

当前项目依赖还不足以支撑 DIY 编辑区，建议新增：

```json
{
  "@shopify/react-native-skia": "画布渲染引擎",
  "react-native-reanimated": "高性能手势动画",
  "expo-image-picker": "相册/相机选图",
  "expo-media-library": "保存到系统相册、可选的自定义媒体库读取",
  "expo-image-manipulator": "本地裁剪与基础图像处理",
  "expo-file-system": "草稿 JSON 与素材持久化",
  "zustand": "Draft 与 Editor 状态管理"
}
```

可选：

```json
{
  "expo-font": "自定义字体",
  "nanoid": "轻量 ID 生成"
}
```

---

## 19. 分期建议

### Phase 1：先打通完整链路

- DIY 页面 UI 百分百还原
- 从手机工艺页进入 DIY
- 本地草稿创建 / 读取 / 自动保存
- 图片导入
- 前景/背景双 Scene
- 单元素选中
- 拖拽 / 缩放 / 旋转
- 图层列表与上下移动
- 预览图导出
- 返回工艺页摘要回填

### Phase 2：补足编辑器能力

- 文字工具完整编辑
- 贴纸工具
- 撤销 / 重做
- 删除 / 复制 / 锁定
- 背景图透明度完整联动

### Phase 3：补抠图与提交流程

- 抠图能力接入
- 高分辨率导出图
- 提交设计接口
- 草稿列表 / 删除 / 恢复

---

## 20. 风险与规避

### 风险 1：Skia 交互实现复杂

规避：

- 先单选、4 角缩放、1 旋转手柄
- 不要一开始做多选

### 风险 2：相册 URI 失效导致回填失败

规避：

- 选图后立即复制入沙盒

### 风险 2.1：权限模型设计错误导致审核或体验问题

规避：

- 导入图片优先走系统 picker，不做首屏抢权限
- 自定义媒体库读取单独立项
- Android 13+ 仅申请 `photo`
- Android 14+ / iOS limited access 预留二次授权入口
- 非视频场景去掉 `RECORD_AUDIO`

### 风险 3：抠图方案不稳定

规避：

- 抠图独立服务层
- 先留接口，不把它写死在编辑器核心

### 风险 4：草稿 JSON 结构早期混乱

规避：

- 从第一天开始做 `schemaVersion`
- 把 Draft、Scene、Element、Asset 分层

### 风险 5：工艺页与 DIY 页状态割裂

规避：

- 全链路围绕 `draftId`
- 不继续依赖页面间零散参数拼接

---

## 21. 测试方案

### 单元测试

- 草稿序列化 / 反序列化
- 元素新增 / 删除 / 复制
- 图层升降算法
- transform 计算
- migration 升级

### 集成测试

- 创建草稿 -> 进入 DIY -> 导入图片 -> 返回工艺页摘要回填
- 再次进入 DIY -> 恢复元素位置和层级

### 手工测试重点

- 拖拽是否顺滑
- 缩放旋转是否稳定
- 选中框和手柄命中是否准确
- 返回后是否丢数据
- App 冷启动后草稿是否还能恢复

---

## 22. 关键架构决策摘要

### ADR-001

采用 **React Native 原生编辑器 + Skia**，不采用 WebView + Web Canvas 作为正式方案。

### ADR-002

采用 **Draft-First 草稿模型**，手机型号、工艺、材质、DIY 内容统一归于一个 `draftId`。

### ADR-003

采用 **AsyncStorage 存索引 + FileSystem 存完整草稿与素材** 的本地持久化方案。

### ADR-004

抠图能力抽象为独立 `cutout-service`，不与编辑器核心强耦合。

---

## 23. 最终建议

如果你接下来让我开始做，我建议实施顺序不要直接扑向“全部功能”，而是：

1. 先补出真正的 **DIY 编辑区页面路由**
2. 打通 **draftId 主链路**
3. 先完成 **图片元素 + 手柄 + 图层 + 本地保存**
4. 然后补 **文字 / 贴纸**
5. 最后接 **抠图 / 提交**

这样风险最小，而且每一步都能真实可测。
