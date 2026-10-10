# DIY UI 与操作层分步重构

决策日期：2026-10-10。执行顺序以本文为准；P0–P7 保留为最终架构与验收门禁，不再要求先完成全部领域层才开始页面拆分。

## 1. 核心假设与边界

- 先搬原 UI，再拆操作编排；布局、按钮状态、弹层顺序与基本功能不变，不建立能力演示沙盒。
- 用户已允许暂时复用旧 Hook、仓储、画布和组件；每步记录旧依赖，最终迁到新领域层后移除，不能把临时转发作为最终实现。
- 直接切换已迁移页面的正式路由，旧页面不删除；未迁移的页面继续旧实现。
- 当前保持 schema v2、旧存储 key、24 层上限与原导出规则；schema v3、20 层与统一 SVG 属于后续独立改动，不能混入纯 UI 搬迁。
- 每次新增或迁移的代码都必须补充中文注释：说明页面边界、状态来源、关键门禁、写回顺序和临时旧依赖；复杂手势、异步请求、失败回滚与配置常量必须在方法或配置旁注明原因。仅格式迁移也要保留可追溯注释，不用注释堆砌重复代码。
- 不改订单、登录、工厂合成算法、3D Runtime、版本号；不重新开放贴纸或抠图图库入口。

## 2. 执行步骤与优先级

| 步骤 | 优先级 | 迁移功能与交付 | 验收重点 | 状态 |
| --- | --- | --- | --- | --- |
| S0 基线 | 最高 | 冻结单双层 × 裸壳/磁环四组合的 JSON、素材、导出图与双端录像；诊断 Android 首次拖动阻塞 | 使用相同素材比较 UI、输出尺寸与拖动反馈 | 待设备验证；不阻止保行为页面拆分，但阻止画布替换 |
| S1 入口与预览页 | 高 | DIY 入口、360° 预览页按完整 `index.* + components/` 模板拆分，切正式页面导出 | 加载态、单双层分派、预览/查看文案、会话读取、退出时序 | 代码已迁移；静态与设备结果见第 4 节 |
| S2 工作区总览与基础 UI | 高 | 新建 workspace 模板，先拆顶部栏、总览态、精调容器；原有事件与导出画布布局逐项搬迁 | 总览→精调→确认→总览；单双层切换；隐藏导出画布仍是裁剪容器的兄弟节点 | 代码已迁移、静态对照通过；设备验收待完成，见第 5 节 |
| S3 图片与裁剪 | 高 | 图片面板、相机/相册操作与 image-crop 页面迁移；API 文件只承载本页数据访问 | 普通图片直接入画布，显式流程才裁剪；权限失败、取消、动图拦截、裁剪写回 | 裁剪子批次代码已迁移；图片面板/选图操作待迁，设备验收待完成，见第 6 节 |
| S4 图层与基础编辑 | 高 | 图层面板和选中操作 UI，拆拖动、缩放、旋转、翻转、复制、删除、排序及 undo/redo 编排 | 选中框跟随；非活动场景不可编辑；排序不丢层；单层无透明度控件 | 图层面板 UI 子批次已迁移；基础编辑操作与设备验收待完成 |
| S5 文字、描边与抠图 | 中 | S4 完成后，按文字→描边→选中图片抠图三个独立批次迁移现有 sheet 与操作 Hook；补全中文注释，不改画布与远端抠图契约 | 字体/颜色恢复；取消与确认；请求失败可重试；弹层不重叠；不开放隐藏图库 | 待实施；先完成 S4，本轮不迁移抠图 |
| S6 保存、提交与导航 | 高 | 将现有导出和交互锁移入 workspace/use-diy-export.ts；拆保存、离开确认与预览跳转编排 | 最新状态导出；失败解锁；保存重开；提交≠下单；单/双层印刷图齐全 | 待实施 |
| S7 新领域替换与清理 | 高 | 在上述稳定 UI 上逐项落实 P1–P4：命令/持久化、统一画布（此处才评估 iOS/Android 改为 react-native-svg）、导出/预览；迁移外部消费者后执行 P6/P7 | 独立 v3 存储、20 层规则、双端完整人工验收和删除门禁 | 待实施 |

每次只交付一个步骤或一个子功能，不一次性重写 workspace 的全部功能。S2 将剩余闭包机械迁入新逻辑层以保留生命周期，具体功能重构仍按 S3–S6 拆分。高风险闭包若无法安全拆开，应在同一功能批次保留完整依赖，不为缩短文件制造重复状态机。每个批次独立检查与留痕；未验收不标为功能完成。

页面职责：index.tsx 组合视图；index.logic.ts 管理状态、事件和导航；index.api.ts 负责数据访问/DTO（没有请求时保留说明，不制造假 API）；index.type.ts 定义参数与视图契约；components/ 放局部 UI。新增/迁移代码必须补中文注释，重要方法、异步门禁、写回顺序和配置必须说明“为什么”；新增诊断标题使用中文。S4/S5 的 UI/操作迁移不改 iOS 画布宿主，react-native-svg 替换属于 S7 统一画布批次。

## 3. 真机调试与切回旧版

无需新增原生配置或路由参数。真机用现有 Dev Client，执行 `npm run start -- --dev-client --lan`，手机与电脑连接同一局域网。复用现有 Metro 时不重复启动；API 地址不能使用手机上的 `127.0.0.1`。从首页选择机型、效果和材质后进入原 `/diy-editor`，再从 360° 按钮进入原 `/design-preview`。

当前唯一切换点是 `components/screens/craft/index.ts` 的三个导出：

```ts
// 当前：新入口、预览与裁剪页，内部仍使用旧领域数据。
export { DiyEditorScreen } from './diy';
export { DesignPreviewScreen } from './diy/design-preview';
export { DiyImageCropScreen } from './diy/image-crop';

// 回退时：将上面三行分别替换为以下旧导出，不能同时保留同名导出。
export { DiyEditorScreen } from './diy-editor-screen';
export { DesignPreviewScreen } from './design-preview-screen';
export { DiyImageCropScreen } from './diy-image-crop-screen';
```

可单独回退其中一页；新旧预览页共用原内存会话，入口参数没有变化。`app/` 的三个薄路由和 Stack 配置不需要修改。裁剪页已切换，可按上面导出单独回退，不影响 S1/S2。改完后重载 App，并按相同草稿与相同素材复测；不用 `git reset`，不用删除新目录或重建原生包。

过渡期共享旧草稿，编辑会正常写回；如需严格新旧输出对照，先归档 S0 素材与 JSON，不能把同一草稿连续修改后的两次结果当作等价证据。新领域接入时必须落实 interfaces.md 的隔离存储，避免测试新页面清空旧草稿。

## 4. S1 留痕（2026-10-10）

- 已迁移：入口参数解析、草稿加载态、单/双层分派；预览视图、会话读取、交互结束后挂载、返回防重与 WebView 两帧卸载时序。
- 暂时依赖：`useDiyEditor`、旧 workspace、旧 Preview Session；画布、仓储和导出行为不变。入口原本就有入口与工作区两次 Hook 调用，本批不合并其生命周期。
- 上下游：首页/编辑器/订单继续生产原预览会话；新页读取同一存储并通过既有 PhoneCaseDesignPreview 展示。无持久化字段、API、原生或生成资产变化。
- 静态检查：`npm run lint` 通过（0 错误、19 个现有警告，新目录无警告）；`npx tsc --noEmit` 通过；`git diff --check` 通过。临时 Node/TypeScript AST 对照检查通过：预览页两种返回视图、Viewer 参数、入口加载视图一致（忽略缩进）；返回处理的防重、会话删除及两帧卸载代码一致；正式导出与旧页保留检查通过。这些不代表视觉或原生验收。
- 设备验证：待执行。当前会话未提供技能要求的 `mcp__node_repl__js` / Computer Use，不能操作双端模拟器完成验收。
- 真机检查：四组合入口、加载态、360°预览、查看模式、反复点击返回、预览返回继续编辑、保存重开；首页/订单预览无回归；游客门禁和短信 `13100000001/111111` 回跳保持不变，不完成真实支付。缺少会话时仍按旧行为返回，不在本批另改错误兜底。

后续每批在这里追加日期、步骤、变更功能、遗留旧依赖、验证命令/设备/结果和回退位置；不将“代码迁移”与“人工验收通过”混为一项。

## 5. S2 留痕（2026-10-10）

- 已迁移：新 workspace 完整页面模板；总览视图、精调顶部栏、可视区容器与工作区局部弹层；总览选场景、进入编辑、上传、切颜色、下一步五项操作归入逻辑层。
- 状态与编排：原 workspace 的 Hook、refs、effects、交互锁、导出队列与操作闭包保持执行顺序，机械迁入 `workspace/index.logic.ts`，没有重写领域命令。视图组合在 `index.tsx`；逻辑层没有 JSX。图片、图层、文字、抠图及保存/导出的细化拆分仍按 S3–S6 实施，`use-diy-export.ts` 尚未创建。
- 层级保护：精调可视区容器仍是原来的单个 View，裁剪样式未变；隐藏导出画布仍在该容器之后，作为兄弟节点。总览、加载态、失败态及弹层继续原布局；顶部确认/预览禁用规则不变。
- 暂时依赖：旧 `useDiyEditor`、画布/刻度尺/面板、字体/描边/抠图 Hook 和对应 sheet、Preview Session、v2 仓储与导出规则；不新增持久化 key、API、原生配置或生成资产。
- 上下游：旧领域提供草稿/资产与编辑事件；新工作区组织可见 UI 和原隐藏导出画布，保存/预览/提交继续原契约。提交不创建订单，单/双层印刷图规则不变。
- 自动检查：`node --test components/screens/craft/diy/workspace/migration.test.mjs` 四项静态迁移对照通过，覆盖 Hook/事件顺序、五项总览操作、总览视图、顶部栏/可视区展开及导出画布层级与生成代码。该测试仅供迁移期，S7 删除旧实现时一并移除，不能替代原生交互验收。
- 校验结果：`npx tsc --noEmit` 通过；`npm run lint` 通过（0 错误、19 个现有警告），新工作区定向 ESLint 无警告；`git diff --check` 通过。旧 workspace 与旧 overview 相对 HEAD 无差异，本轮未改动已有暂存内容。
- 设备验证：待执行。当前工具清单仍无技能要求的 `mcp__node_repl__js` / Computer Use，未启动模拟器，也没有设备截图；不能宣称 iOS/Android 功能与视觉已通过。
- 真机待验：四组合分别完成总览→上传/编辑→精调→顶部/底部确认→总览；双层场景及下一步；取消选图不跳精调；预览不可用/准备中禁用态；保存重开；离开确认和提交；游客登录门禁及短信登录回跳。对照旧版间距、标题、安全区、透明度条、按钮状态和导出图。

只回退 S2（保留 S1 的新入口与预览）：将 `components/screens/craft/diy/index.tsx` 首行导入从 `./workspace` 改回 `../diy-editor-workspace`。完整退回旧入口仍使用第 3 节 craft 导出切回方法；旧 workspace 与旧 overview 均未修改。回退后重载 App，无需清草稿或重建原生包。

## 6. S3 裁剪子批次留痕（2026-10-10）

- 已迁移：`image-crop/index.tsx` 组合视图；`index.logic.ts` 承接原参数解析、状态/effects、五个手势、预设与确认写回；`index.type.ts` 定义路由与舞台契约；`components/crop-stage.tsx` 保留图片、四块遮罩、九宫格、四角句柄和加载态。
- 数据边界：`index.api.ts` 暂时直接转发旧仓储的 `loadDiyDraft` / `addImageAssetToDraft` / `storePendingCutoutAsset` 与 Expo 图片处理；旧裁剪几何工具和图标仍复用。抠图上传/待确认、素材复制、24 层预算和导出失效仍由旧领域负责；不新增 key、请求、schema、原生配置或生成资产。
- 保持原行为：默认自由裁剪，比例顺序自由→4:3→9:16→1:1；普通图片长边超过 2000px 时裁剪并缩放为 JPEG/0.85，其余 PNG/1，抠图不缩小；图片处理后等待 120ms 再写回。普通图片确认前重读草稿并校验 24 层；抠图必须有 remoteUri 才返回。原文件名/mimeType 元数据、返回按钮与错误提示不做顺手修复。
- 上下游：旧 `useDiyEditor.addCutoutFromPicker` 继续生产原 `/diy-image-crop` 参数，仓储继续生成待确认素材并由原工作区消费。当前调用来自隐藏抠图图库流程，本批不开放入口；精修工具条的选中图片抠图流程不变。普通相机/相册选图仍直接入画布，不强制裁剪。图片面板及相机/相册操作的独立迁移仍待后续 S3 子批次。
- 路由与回退：只修改 `components/screens/craft/index.ts` 的裁剪导出为 `./diy/image-crop`；切回 `./diy-image-crop-screen` 即单独回退。本轮旧裁剪页、`app/diy-image-crop.tsx`、Stack、旧 Hook/仓储均未改动，无需清草稿或重建原生包。
- 自动检查：`node --test components/screens/craft/diy/image-crop/migration.test.mjs components/screens/craft/diy/workspace/migration.test.mjs` 8 项通过（裁剪 4 项、工作区 4 项）。裁剪测试对照完整 Hook/确认语句、原路由参数、预设/文件名规则、展开后的完整 JSX/事件/舞台 props 与 API 转发；属于迁移期源码对照，S7 删除旧页时移除，不代替运行时验收。`npx tsc --noEmit` 通过；`npm run lint` 0 错误、19 个现有警告；`git diff --check` 通过。影响报告脚本不存在，已以调用链搜索确认范围。
- 设备验收待完成：当前工具清单无技能要求的 `mcp__node_repl__js` / Computer Use，未执行模拟器操作，无设备截图。四组合（单双层 × 裸壳/磁环）需对照普通图片直入画布、取消无新增、保存重开；裁剪显式路由需带真实草稿/图片参数验普通 image 模式与 cutout 模式，不通过开放隐藏图库来测试。验收四种比例、移动/四角缩放、缺宽高读取、确认禁用/提交态、取消、2000px 边界、满 24 层拒绝、写回失败解锁、抠图失败/待确认与双层场景；游客门禁和短信登录回跳也待设备回归。

## 7. S4 图层面板 UI 子批次留痕（2026-10-10）

- 已迁移：`workspace/components/layers-panel.tsx` 承接旧 `DiyLayersPanel` 的图层列表、选中高亮、资源缩略图、置顶、置底和删除 UI；`workspace/index.tsx` 已切换到新组件。
- 操作边界：组件只负责受控弹层展示和事件转发；选中状态、操作门禁、图层排序与写回顺序仍由 `workspace/index.logic.ts` 调用旧 `useDiyEditor` 提供，未复制领域状态。
- 暂时依赖：旧 `features/diy-editor` 类型/资源映射、旧 `BottomSheetModal` 和图标；画布、拖动/缩放/旋转/翻转/复制、undo/redo 仍未迁移。S4/S5 不替换 iOS 画布，`react-native-svg` 统一画布替换属于 S7。
- 注释要求：新增文件已补充中文注释，说明状态来源、操作门禁、临时旧依赖和不写草稿的边界；后续 S4 操作拆分沿用同一要求。
- 自动检查：6 项迁移测试通过（含完整图层面板 AST 对照）；TypeScript 通过，Lint 为 0 错误、19 个既有警告；diff 检查通过。命令：`node --test components/screens/craft/diy/workspace/migration.test.mjs components/screens/craft/diy/workspace/components/layers-panel.migration.test.mjs`；另行运行 `npx tsc --noEmit`、`npm run lint`、`git diff --check`。
- 设备验收：待完成。需在四组合草稿中检查图层选中、置顶/置底、删除、空图层态和弹层关闭；当前工具不具备 Computer Use，不能宣称真机通过。
- 精确回退：将 `workspace/index.tsx` 的 `DiyWorkspaceLayersPanel` 导入和 JSX 恢复为 `DiyLayersPanel`（导入 `@/components/diy-editor/panels/diy-editor-panels`）；无需删除新文件、清理草稿或重建原生包。
