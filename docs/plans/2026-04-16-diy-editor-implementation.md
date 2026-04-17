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

- `components/screens/craft/diy-editor-screen.tsx`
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

- `components/screens/craft/select-craft-screen.tsx`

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

- `components/screens/craft/select-effect-screen.tsx`
- `components/screens/craft/select-material-screen.tsx`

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

---

## 11. 2026-04-16 追加进度（首页与工艺链路重构）

### 11.1 首页职责调整

本轮已将首页职责统一到 `/(tabs)/home`：

- `app/index.tsx` 默认重定向到 `/home`
- `app/(tabs)/home.tsx` 成为真正首页入口
- 旧的 `app/(tabs)/home/index.tsx` 在后续整理中已彻底删除，首页只保留 `home` 一条入口

### 11.2 HomeStartPanel 不再作为独立页面

已新增：

- `components/home/home-entry-overlay.tsx`

调整后：

- `HomeStartPanel` 不再单独承载页面逻辑
- 它只作为 `home` 页面的空态全屏覆盖层出现
- 协议弹窗、新人礼包弹窗、设备识别弹层都一起迁入该覆盖层

### 11.3 已有设计优先恢复

已补强 `resolveDiyDraftSession` 的草稿恢复顺序：

1. 显式 `draftId`
2. 当前 `activeDraftId`
3. 草稿索引中的第一个草稿
4. 仅在提供机型信息时再创建新草稿

这意味着：

- 用户回到首页时，如果本地已经有手机壳正在设计，不会再落到“马上开始”空态
- 只有完全没有草稿时，才显示空态覆盖层

### 11.4 手机工艺页多壳能力

手机工艺页顶部已经支持多手机壳页签：

- 点击顶部加号 -> 进入机型选择页
- 选中机型 -> 新建草稿并回到工艺页
- 顶部帽檐式 tab 支持：
  - 当前选中显示完整标题
  - 未选中固定宽度省略
  - 多个 tab 横向滑动
- 删除当前设计后：
  - 若还有其他草稿 -> 自动切换到下一个
  - 若已经没有草稿 -> 返回空态覆盖层

### 11.5 DIY 选中交互补强

选中元素的操作层已从“弱提示”升级为更接近真正编辑器的方案：

- 补齐可视化四角手柄
- 补齐顶部旋转手柄与连杆
- 保留拖拽
- 保留右下角缩放
- 新增双指捏合缩放
- 新增双指旋转

对应文件：

- `components/diy-editor/diy-editor-selection-overlay.tsx`

### 11.6 路由参数策略结论（App 端）

本轮已确认：

- 之前的 `this.validatePath is not a function` 属于 Expo Router Web 侧问题
- 我们当前只做 App 端，因此**允许继续在路由中携带轻量参数**

当前推荐策略：

- 路由参数只传：`draftId / model / brand`
- 完整业务状态仍保存在本地草稿 JSON 中

这样既方便页面之间跳转，又不会让大对象塞进路由。
