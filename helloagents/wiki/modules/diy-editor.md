# 模块：DIY 编辑器

## 入口文件

- `components/screens/craft/diy-editor-workspace.tsx`
- `features/diy-editor/use-diy-editor.ts`
- `features/diy-editor/repository.ts`
- `features/diy-editor/types.ts`
- `components/screens/craft/diy-image-crop-screen.tsx`
- `components/diy-editor/*`

## 草稿存储

- 草稿 JSON 存储在 `expo-file-system` document 下的 DIY 草稿目录。
- 草稿索引和当前激活草稿 ID 存在 AsyncStorage。
- 保存草稿时会重建 `summary` 并更新索引。

## 编辑能力

- 支持图片、抠图、文字、贴纸、图层。
- 双层工艺包含 `background` 和 `foreground` 两个场景。
- 单层工艺主要使用 `foreground`。
- 选中元素后底部浮层提供复制、翻转、置顶、置底等操作。
- 文字元素额外支持字体、颜色、字号调整。

## 文字工具浮层当前状态

- 字体/颜色二级浮层是紧凑横向区域。
- 选中态直接蓝色：`#017BF9`。
- 不应出现大面积无意义留白。

## 图片裁剪

- 入口：相册选图后进入 `DiyImageCropScreen`。
- 普通图片模式：裁剪后调用 `addImageAssetToDraft` 直接入稿。
- 抠图模式：裁剪后调用 `storePendingCutoutAsset`。

## 抠图规则

- 抠图必须以后端接口返回成功结果为准。
- 如果接口没有返回远端抠图图片或失败，直接弹失败。
- 不允许使用原图上传兜底，也不允许失败后直接添加普通图片。
- 抠图成功后写入 `pendingCutoutAssetId`，返回编辑器后显示确认弹窗。
- 用户确认后才将抠图结果加入画布。
- 跳转登录页或离开页面前必须清掉相关弹窗，避免抠图弹窗残留。

## 返回与弹窗

- 编辑器返回时，如果有可编辑内容，会显示二次确认弹窗。
- 有 pending 抠图结果时，先要求用户确认或取消抠图结果。
- `closeAllEditorPopups` 用于路由跳转前清理帮助、离开确认、抠图确认等弹层。

## 提交设计规则

当前最重要规则：

- DIY 编辑器里的“提交设计”只保存当前设计状态、导出图、印刷图，然后返回上一页。
- 不创建订单。
- 不加入“我的设计”。
- 不把草稿设置为 `ready`。

代码位置：

- `DiyEditorWorkspace.handleSubmit`
- `useDiyEditor.submitDraft`

保存字段：

- `renderedPreviewUri`
- `renderedPreviewRemoteUri`
- `printImg1Uri`
- `printImg1RemoteUri`
- `printImg2Uri`
- `printImg2RemoteUri`

## 帮助文案

- 帮助弹窗文字左对齐。
- 单层/双层文案分别由 `DiyHelpModal` 内的 `lines` 控制。

