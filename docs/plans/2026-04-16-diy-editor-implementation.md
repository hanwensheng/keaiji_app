# 2026-04-16 DIY 编辑器实施留痕

## 1. 本次实施目标

把“手机工艺页 -> 第三步选择图片”的半屏弹层交互，升级为完整的 DIY 图片编辑器页面，并完成以下闭环：

- 独立路由页
- 本地草稿 JSON 持久化
- 相册图片导入
- 背景图 / 前景图双场景
- 文字、贴纸、图层面板
- 选中元素拖拽 / 缩放 / 旋转
- 撤销 / 重做
- 画布预览导出
- 提交后回填手机工艺页

---

## 2. 新增的功能域

### 2.1 路由

- `app/diy-editor.tsx`

### 2.2 领域层

- `features/diy-editor/types.ts`
- `features/diy-editor/constants.ts`
- `features/diy-editor/utils.ts`
- `features/diy-editor/repository.ts`
- `features/diy-editor/use-diy-editor.ts`

### 2.3 UI 层

- `components/diy-editor/diy-editor-screen.tsx`
- `components/diy-editor/diy-editor-header.tsx`
- `components/diy-editor/diy-editor-canvas.tsx`
- `components/diy-editor/diy-editor-selection-overlay.tsx`
- `components/diy-editor/diy-editor-opacity-slider.tsx`
- `components/diy-editor/diy-editor-toolbar.tsx`
- `components/diy-editor/diy-editor-footer.tsx`
- `components/diy-editor/diy-editor-preview-modal.tsx`
- `components/diy-editor/panels/diy-editor-panels.tsx`
- `components/diy-editor/diy-editor-icons.tsx`

---

## 3. 已替换的旧链路

### 3.1 手机工艺页

文件：

- `components/select/select-craft-screen.tsx`

调整内容：

- 删除第三步“图片选择半屏弹层”旧交互
- 第三步改成跳转 `/diy-editor`
- 工艺页改为通过 `draftId` 读取 DIY 草稿摘要
- 顶部三点菜单的“删除设计”会同时清掉：
  - 效果
  - 材质
  - 材质规格
  - 画布内容
  - 导出预览图

### 3.2 选择效果页 / 选择材质页

文件：

- `components/select/select-effect-screen.tsx`
- `app/select-material.tsx`

调整内容：

- 确认选择时不再只依赖路由参数
- 会把效果/材质结果正式写入同一个 DIY 草稿

---

## 4. 本地数据结构

### 4.1 草稿主结构

- `draftId`
- `product`
  - `brandName`
  - `modelName`
  - `effectKey / effectLabel`
  - `materialKey / materialLabel`
  - `materialVariantKey / materialVariantLabel`
- `activeScene`
- `scenes`
  - `background`
  - `foreground`
- `assets`
- `renderedPreviewUri`
- `summary`

### 4.2 场景结构

每个场景包含：

- `backgroundOpacity`
- `elements`

### 4.3 元素类型

- `image`
- `cutout`
- `text`
- `sticker`

统一包含：

- `transform`
  - `x`
  - `y`
  - `width`
  - `height`
  - `rotation`
- `zIndex`
- `locked`
- `visible`
- `opacity`

---

## 5. 本地文件存储约定

草稿目录：

- `document/diy-drafts/<draftId>/draft.json`

素材目录：

- `document/diy-drafts/<draftId>/assets/*`

索引：

- AsyncStorage key: `@keaiji/diy-draft-index`

---

## 6. 权限与 Expo 能力落点

### 6.1 相册

- 使用 `expo-image-picker`
- 图片从系统相册选择
- 选择后复制到 App 沙盒目录

### 6.2 本地文件

- 使用 `expo-file-system` 新 API
- 用 `Directory / File / Paths.document`

### 6.3 成图导出

- 使用 `react-native-view-shot`
- 通过捕获画布视图得到本地临时图片 URI
- 导出后的 URI 会写回 `renderedPreviewUri`

---

## 7. 当前已实现交互

### 7.1 头部

- 返回
- 设计背景图 / 设计前景图切换

### 7.2 画布

- 同时渲染背景层与前景层
- 点击元素可以选中
- 选中后显示手柄
- 支持：
  - 拖拽
  - 缩放
  - 旋转

### 7.3 工具栏

- 图片
  - 从相册导入
- 抠图
  - 当前先生成前景抠图占位图层
- 文字
  - 插入文字
  - 编辑选中文字
- 贴纸
  - 贴纸预设插入
- 图层
  - 选择图层
  - 上移 / 下移
  - 显示 / 隐藏
  - 锁定 / 解锁
  - 删除

### 7.4 底部操作

- 预览
- 提交设计

### 7.5 辅助能力

- 自动保存
- 手动保存
- 撤销 / 重做

---

## 8. 当前已知限制

### 8.1 抠图

当前不是 AI 真抠图，也没有本地算法。

现在实现的是：

- 选中图片
- 复制为一个前景图层
- 作为“抠图占位能力”承接设计稿交互

后续可以直接替换成：

- 服务端抠图接口
- 本地模型抠图
- wasm / 原生模块抠图

### 8.2 成图导出

当前导出的是“编辑器视图截图”，优点是快、稳定、实现成本低。

后续如果需要做：

- 高分辨率导出
- 非视图依赖的服务端渲染
- 精确矢量排版导出

建议升级成：

- Skia/Canvas 渲染管线
  或
- 服务端合成引擎

---

## 9. 本次验证结果

已执行：

- `npm run lint`
- `npx tsc --noEmit`

结果：

- 通过

---

## 10. 下一步建议

1. 接入真实抠图能力
2. 给文字元素补字体、颜色、描边、阴影
3. 给图片元素补裁剪、镜像、滤镜
4. 给图层补多选与编组
5. 在工艺页第三步卡片上展示正式成图缩略图
