# 2026-04-17 选择流程与 DIY 编辑器界面修正留痕

## 1. 本次改动目标

今天的改动主要集中在两条链路：

- 手机工艺首页 `home`
- DIY 编辑器 `diy-editor`

目标不是新增新业务流程，而是把现有链路里已经暴露出来的交互与布局问题收紧，重点解决：

- `home` 顶部灰色留白过大
- 首页职责和旧 `home` 兼容路由混杂
- 顶部三点 `MoreIcon` 脱离内容流、位置悬空
- 顶部三点菜单尺寸偏小、浮层质感弱
- 效果页 / 材质页底部 tab 与主图切换逻辑不清
- DIY 编辑器画布操作不跟手，元素几乎无法放大、移动、旋转
- DIY 编辑器底部和头部布局细节不稳定
- 文字图层缺少字体、颜色、字号、双击编辑等能力
- 提交设计、切换机型、删除工作区缺少确认弹窗
- 通用底部弹层最小高度过高，小内容弹层留白明显
- 图片导入时丢失裁剪步骤
- 最终预览图在保存 / 提交链路里有被旧草稿覆盖的风险

---

## 2. `home` 首页链路修正

### 2.1 首页职责统一

当前首页以 `/(tabs)/home` 作为唯一真实入口：

- `app/index.tsx` 仍然只负责重定向到 `/home`
- 旧的 `app/(tabs)/home/index.tsx` 已删除
- `app/(tabs)/_layout.tsx` 中也移除了旧 `home/index` 的隐藏 screen

这次调整后，首页职责更清晰：

- `home` 既是 tab 首页
- 也是手机工艺主承接页
- 不再维护第二条“旧首页兼容页”

### 2.2 `home` 顶部导航头修正

排查时发现 `app/(tabs)/home.tsx` 一度错误使用了：

- `Stack.Screen`
- `headerShown: true`

这会导致页面额外出现一层标题栏，视觉上放大顶部空白。

现已改为：

- `Tabs.Screen`
- `headerShown: false`

### 2.3 顶部灰色壳体与机型 tab 间距收紧

`components/select/selection-page-shell.tsx` 顶部原本通过 `insets.top - 34` 这类偏移方式估算，导致：

- 状态栏下方到机型 tab 之间灰区过高
- 真机上显得页面内容被整体压得过低

现已改成更直接的排版方式：

- 以 `safe area top + 固定小间距` 为顶部起点
- 顶部灰色区域高度直接跟随机型 tab 高度
- 机型 tab、右上加号、下方白色转折曲线统一按同一纵向基准排布

### 2.4 三点菜单按钮改为内容区内单独一行

`MoreIcon` 不再绝对定位在顶部灰色壳体上，而是：

- 放入白色内容区
- 单独占一行
- 整行右对齐
- 位于“选择效果”卡片上方

菜单弹层仍然跟随按钮展开，但锚点改成从内容区里的这一行展开。

### 2.5 顶部切换型号 / 删除设计补上确认弹窗

`components/select/selection-page-shell.tsx` 中，顶部两个高风险动作已经统一改成：

- 右上角 `+`
- 三点菜单里的 `切换型号`
- 三点菜单里的 `删除设计`

以上动作都不会立即执行，而是：

- 先弹确认窗
- 用户确认后再真正执行跳转或删除

对应确认文案当前为：

- 切换手机型号
- 确认删除该工作区?

### 2.6 三点菜单浮层改为大卡片样式

顶部三点菜单不再使用原来的窄小白框，而是改成更接近原型的大卡片浮层：

- 面板更宽
- 圆角更大
- 图标与文字尺寸同步放大
- 每一行点击高度更充足
- 增强阴影和悬浮感

这一版的目标不是完全复刻原型，而是先把“可点性、层级感、真机观感”收回来。

---

## 3. 选择效果 / 选择材质页修正

### 3.1 预览切换与底部 tab 职责拆分

本轮把两类切换明确分开：

- 中部左右箭头：切换上方手机壳效果图预览
- 底部左右 tab：切换效果 / 材质项本身

避免了“箭头看起来像是在切 tab”的误解。

### 3.2 底部 tab 样式修正

`components/select/selection-option-page.tsx` 中：

- 底部两个 tab 已改成左右各占一半
- 文本居中
- 选中态背景为白色
- 未选中态不显示勾选图标
- 未选中态文字保持居中，不被勾选占位挤偏

### 3.3 底部留白压缩

选择效果、选择材质与编辑器相关底部安全区都做过一轮压缩，主要目标是：

- 底部按钮不再离屏幕底部过远
- 但仍保留必要安全区，避免真机手势区冲突

---

## 4. DIY 编辑器交互增强

### 4.1 画布与元素手势修正

`components/diy-editor/diy-editor-selection-overlay.tsx` 与
`components/screens/craft/diy-editor-screen.tsx` 做了较大调整。

核心修正如下：

- 选中元素后，拖拽 / 缩放 / 旋转响应被重新梳理
- 选中元素不再只“抖一下”
- 当没有选中元素时，整个手机壳画布支持双指缩放
- 画布缩放与元素缩放职责分离
- 元素允许在手机壳可视区域内更大范围活动，不再过早被边界卡死

### 4.2 文本图层能力补齐

文字图层相关能力已补齐到当前风格版本：

- 选中文字后出现独立底部操作栏
- 支持字体切换
- 支持颜色切换
- 支持字号增减
- 支持水平翻转 / 垂直翻转
- 支持置顶 / 置底
- 双击已选中的文字，可直接打开文字编辑输入

### 4.3 图片 / 贴纸图层操作栏

图片和贴纸被选中后，底部操作栏切换为对应图层工具：

- 复制
- 水平翻转
- 垂直翻转
- 置顶
- 置底

并保持与默认工具栏相同高度和同一套图标尺度。

### 4.4 编辑器头部与帮助说明

`components/diy-editor/diy-editor-header.tsx` 已更新：

- 返回、背景图、前景图、帮助图标重新对齐
- 右上角图标改为问号帮助图标
- 点击后会弹出使用说明

### 4.5 提交设计补上确认弹窗

编辑器底部 `提交设计` 不再直接提交，而是先走确认流程：

- 点击 `提交设计`
- 弹出 `提交确认`
- 用户确认后才真正提交

对应确认弹层已抽成可复用的 `components/ui/confirm-action-sheet.tsx`，并由
`components/diy-editor/diy-editor-submit-confirm-modal.tsx` 负责编辑器场景包装。

### 4.6 图片导入升级为项目自定义裁剪步骤

此前图片导入被直接接到了相册选择，丢掉了原本应该存在的裁剪过程。
后续又确认：系统 `allowsEditing` 不能满足 App 侧“自由裁剪 + 固定比例预设”的要求，
因此本轮正式改为项目自定义裁剪页。

现已调整为：

- 打开系统图片选择器
- 跳转到 `/diy-image-crop`
- 支持自由裁剪
- 支持固定比例 `4:3 / 9:16 / 1:1`
- 裁剪确认后再复制素材进入本地草稿目录
- 返回 DIY 编辑器时自动刷新草稿，直接看到最新回填结果

对应代码落点：

- `app/diy-image-crop.tsx`
- `components/screens/craft/diy-image-crop-screen.tsx`
- `features/diy-editor/crop-utils.ts`
- `features/diy-editor/repository.ts`
- `features/diy-editor/use-diy-editor.ts`

---

## 5. DIY 编辑器布局修正

### 5.1 画布区域重新排版

`components/screens/craft/diy-editor-screen.tsx` 中部布局从“多组绝对定位硬塞”调整为更稳定的内容区排布：

- 手机壳整体下移
- 手机壳整体略微放大
- 撤销 / 重做 / 保存跟随内容区底部定位
- 后续再调整底部安全区时，不会轻易把整块内容一起顶歪

### 5.2 左侧透明度控件重排

`components/diy-editor/diy-editor-opacity-slider.tsx` 当前结构已改为：

- 顶部：标题
- 中部：竖向进度条
- 底部：百分比

并且透明度整组会沿手机壳可编辑区做 Y 轴居中。

### 5.3 预览 / 提交按钮对齐

`components/diy-editor/diy-editor-footer.tsx` 已调整：

- 左右按钮外边距一致
- 底部额外灰色空白被压缩
- 原先模拟 iPhone 的黑色底部横条已移除

### 5.4 通用底部弹层收口

这轮还顺手收掉了通用底部弹层本身的两个问题：

- 默认最小高度过高
- 文本输入时键盘容易遮住内容

对应处理如下：

- `components/ui/standard-bottom-sheet.tsx` 去掉默认半屏最小高度
- 小内容弹层改为按内容自适应高度
- `components/ui/bottom-sheet-modal.tsx` 增加键盘避让能力
- 文字输入面板接入键盘避让，输入框不再轻易被键盘盖住

### 5.5 图层管理面板重构

图层管理不再沿用旧版的：

- 先选中图层
- 再去底部按钮区点“上移 / 下移 / 删除”

而是改成更接近原型的单行图层列表：

- 顶部居中标题 `图层管理`
- 右上角收起箭头
- 每一行左侧展示图层缩略内容
- 每一行右侧直接提供置顶、置底、删除

这次重构还把图层操作从“依赖当前选中元素”改成了“可按元素 ID 直接执行”，这样行内按钮点哪一层就改哪一层。

### 5.6 壳体透明度语义修正

左侧透明度滑条此前是把整个场景容器一起调透明，导致用户自己加的图片、文字、贴纸也跟着一起变淡。

现已改成：

- `背景图透明度` 只作用于底部手机壳参考图
- `前景图透明度` 只作用于顶部手机壳前景遮罩
- 用户自己添加的图层保持各自原本的不透明度，不再被场景滑条整体连带

### 5.7 预览图持久化与草稿恢复修正

今天除了 UI，也补了几处会直接影响体验的底层问题：

- 预览图在 `保存 / 提交设计` 链路中可能被旧草稿覆盖
- 更换效果 / 材质后，旧的最终成图没有及时失效
- 带机型上下文进入编辑器时，可能误回到索引里的旧草稿
- 保存失败时，界面仍会错误提示“已保存”

现在对应行为已经修正为：

- 最新预览图会跟随保存 / 提交一起落盘
- 更换效果 / 材质后会主动清空过期成图并打回编辑中
- 草稿恢复优先按 `draftId / brand / model` 匹配
- 只有真正保存成功才会提示已保存

---

## 6. 本次新增或重点变更文件

### 6.1 选择流程相关

- `app/(tabs)/_layout.tsx`
- `app/(tabs)/home.tsx`
- `components/screens/craft/select-craft-screen.tsx`
- `components/select/selection-page-shell.tsx`
- `components/select/selection-option-page.tsx`
- `components/select/select-options.ts`
- `components/ui/confirm-action-sheet.tsx`
- `hooks/use-design-scale.ts`

### 6.2 DIY 编辑器相关

- `app/diy-image-crop.tsx`
- `components/screens/craft/diy-editor-screen.tsx`
- `components/screens/craft/diy-image-crop-screen.tsx`
- `components/diy-editor/diy-editor-header.tsx`
- `components/diy-editor/diy-editor-canvas.tsx`
- `components/diy-editor/diy-editor-selection-overlay.tsx`
- `components/diy-editor/diy-editor-selection-actions.tsx`
- `components/diy-editor/diy-editor-opacity-slider.tsx`
- `components/diy-editor/diy-editor-footer.tsx`
- `components/diy-editor/diy-editor-icons.tsx`
- `components/diy-editor/panels/diy-editor-panels.tsx`
- `components/diy-editor/diy-editor-submit-confirm-modal.tsx`
- `components/ui/bottom-sheet-modal.tsx`
- `components/ui/standard-bottom-sheet.tsx`
- `features/diy-editor/constants.ts`
- `features/diy-editor/crop-utils.ts`
- `features/diy-editor/repository.ts`
- `features/diy-editor/types.ts`
- `features/diy-editor/use-diy-editor.ts`
- `features/diy-editor/utils.ts`

---

## 7. “我的设计”与占位壳图统一补充留痕

### 7.1 我的设计固定首 tab 并入统一 tabs 体系

首页顶部“我的设计”不再单独维护一套 leading tab 结构，而是直接固定写进顶部 tabs 的第一个位置：

- 与其他手机壳草稿 tab 共用同一个渲染组件
- 共用同一套帽檐式曲线、选中态、横向滚动与切换交互
- 选中“我的设计”时展示设计列表，选中其他 tab 时展示手机工艺三步卡片

这样后续顶部样式微调时，只需要维护一份 tabs 实现，不会再出现两套逻辑来回漂移。

### 7.2 我的设计列表补齐复制 / 删除

首页“我的设计”列表卡片已补齐两种操作：

- 长按卡片：弹出半屏确认 sheet，确认后删除设计
- 点击卡片内复制 icon：弹出半屏确认 sheet，确认后复制设计

复制逻辑已经下沉到草稿仓储层，不只是复制一份 JSON，而是会同时复制：

- 新草稿 id
- 新元素 id
- 新素材 id
- 独立的新素材文件
- 独立的新预览图文件

这样删除原设计后，不会把复制后的设计素材一起删掉。

### 7.3 我的设计详情页补齐复制确认

`/my-design-detail` 页面已接入复制设计：

- 点击顶部复制 icon
- 弹出半屏确认 sheet
- 确认后复制当前设计
- 保持停留在详情页，并用 toast 告知复制成功

### 7.4 设计结果相关占位壳图统一

为避免编辑器、预览弹层、我的设计列表、详情页混用不同占位图，当前已统一规则：

- DIY 编辑器主画布手机壳底图固定使用 `assets/images/default-phone.png`
- 我的设计列表卡片无预览图时使用 `default-phone.png`
- 我的设计详情页无预览图时使用 `default-phone.png`
- 编辑器预览弹层没有导出图时使用 `default-phone.png`

这里没有改效果页 / 材质页的设计稿占位图，因为它们属于工艺选择链路，不属于设计结果展示链路。

---

## 8. 当前结果

截至 2026-04-17，本地 App 版本的状态可以概括为：

- `home` 已成为唯一真实首页
- 首页顶部机型区、三点菜单、卡片区关系更清晰
- 切换型号、删除设计、提交设计都已经补上确认弹窗
- 全局半屏弹层底座已从自研 `Modal + Animated` 迁移为 `react-native-actions-sheet`
- 顶部三点菜单已经改成更接近原型的大卡片浮层
- 效果页 / 材质页的“预览切换”与“选项切换”职责已分开
- DIY 编辑器已具备可用的画布基础编辑能力
- 文字图层功能已从“只可输入”补到“可编辑样式与字号”
- 图层管理已改成列表行内操作
- 壳体透明度已经和用户图层透明度解耦
- 编辑器主要布局问题已从“明显错位”收敛到“可继续细调”
- 删除最后一个设计时，首页已改为先清空残留路由参数，再稳定回到 `HomeEntryOverlay`
- `HomeEntryOverlay` 的空态层补上轻量淡入淡出，最后一个设计删除后的回首页体验更平滑
- 已完成针对 `320` 宽小屏、`375x667` 短屏的首轮适配修复，关键链路不再因固定高度顶出底部操作区

---

## 9. 追加修复（分辨率专项）

在原有 UI 修复之外，后续又补了一轮分辨率专项修复，重点处理“固定高度 + 短屏溢出”：

- `use-design-scale.ts` 最小缩放从 `0.92` 下调到 `0.85`，兼容 320 宽设备
- 机型选择页移除强制 `minHeight`，不再硬撑内容高度
- 效果页/材质页的预览区改成按剩余视口高度自适应
- 手机工艺页三步骤内容区改为 `ScrollView` 承载
- DIY 编辑器中部内容按可用高度等比压缩
- 图片裁剪页舞台最低高度放宽，短屏下不再挤压底部区域

---

## 10. 验证方式

本轮改动完成后，持续使用以下命令做静态校验：

- `npm run lint`
- `npx tsc --noEmit`

本轮半屏弹层迁移后，同样通过以上两条命令完成了静态校验。

---

## 11. 后续仍可继续微调的点

虽然今天这轮已经把大问题收掉，但后续仍可继续打磨：

- `home` 顶部灰色区与卡片首屏间距的最后 1-2 档微调
- `MoreIcon` 所在行与首张卡片之间的视觉节奏
- DIY 编辑器手机壳显示尺寸与下沉量继续微调
- 真机多机型下的安全区适配复查
