# S1–S6 UI 与操作层迁移留痕

> 归档日期：2026-10-12。S1–S6 迁移已结束，用户反馈真机比较后功能基本正常；整体回归由测试人员在全部重构完成后执行，双端完整证据仍待补齐。
> 本文保留当时的任务、交付、风险与回退记录，旧状态（v2、24 层、旧领域依赖、子批次待迁）仅代表对应交付时间，不是当前待办。当前进度见 [总入口](../ui-operation-steps.md)，测试清单与当前命令见 [统一验收](../verification.md)。
> 第 3 节的三页面切换仅适用于当时的 UI 迁移；S7 已接入新领域，完整回退须恢复全部消费者与 v2 读写，见 [S7 回退门禁](./s7-domain-refactor.md#5-回退与删除门禁)。

决策日期：2026-10-10。以下章节保留原编号，供历史引用；不再作为当前执行顺序。

## 1. 核心假设与边界

- 先搬原 UI，再拆操作编排；布局、按钮状态、弹层顺序与基本功能不变，不建立能力演示沙盒。
- 用户已允许暂时复用旧 Hook、仓储、画布和组件；每步记录旧依赖，最终迁到新领域层后移除，不能把临时转发作为最终实现。
- 直接切换已迁移页面的正式路由，旧页面不删除；未迁移的页面继续旧实现。
- 当前保持 schema v2、旧存储 key、24 层上限与原导出规则；schema v3、20 层与统一 SVG 属于后续独立改动，不能混入纯 UI 搬迁。
- 每次新增或迁移的代码都必须补充中文注释：说明页面边界、状态来源、关键门禁、写回顺序和临时旧依赖；复杂手势、异步请求、失败回滚与配置常量必须在方法或配置旁注明原因。仅格式迁移也要保留可追溯注释，不用注释堆砌重复代码。
- 不改订单、登录、工厂合成算法、3D Runtime、版本号；不重新开放贴纸或抠图图库入口。
- 2026-10-10 补充：贴纸已由用户明确作为废弃功能处理，不迁入新模块；按第 8 节分批删除残留。保 UI/功能要求针对仍有效的功能，不要求保留废弃能力。文字、描边和选中图片抠图仍有效，不能因旧面板入口隐藏而误删。

## 2. 执行步骤与优先级

| 步骤 | 优先级 | 迁移功能与交付 | 验收重点 | 状态 |
| --- | --- | --- | --- | --- |
| S0 基线 | 最高 | 冻结单双层 × 裸壳/磁环四组合的 JSON、素材、导出图与双端录像；诊断 Android 首次拖动阻塞 | 使用相同素材比较 UI、输出尺寸与拖动反馈 | 待设备验证；不阻止保行为页面拆分，但阻止画布替换 |
| S1 入口与预览页 | 高 | DIY 入口、360° 预览页按完整 `index.* + components/` 模板拆分，切正式页面导出 | 加载态、单双层分派、预览/查看文案、会话读取、退出时序 | 代码已迁移；静态与设备结果见第 4 节 |
| S2 工作区总览与基础 UI | 高 | 新建 workspace 模板，先拆顶部栏、总览态、精调容器；原有事件与导出画布布局逐项搬迁 | 总览→精调→确认→总览；单双层切换；隐藏导出画布仍是裁剪容器的兄弟节点 | 代码已迁移、静态对照通过；设备验收待完成，见第 5 节 |
| S3 图片与裁剪 | 高 | 图片面板、相机/相册操作与 image-crop 页面迁移；API 文件只承载本页数据访问 | 普通图片直接入画布，显式流程才裁剪；权限失败、取消、动图拦截、裁剪写回 | 裁剪子批次代码已迁移；图片面板/选图操作待迁，设备验收待完成，见第 6 节 |
| S4 图层与基础编辑 | 高 | 图层面板和选中操作 UI，拆拖动、缩放、旋转、翻转、复制、删除、排序编排（撤销/重做不迁移） | 选中框跟随；非活动场景不可编辑；排序不丢层；单层无透明度控件 | 面板与变换/图层操作 Hook 已拆分接线；设备验收待完成，见第 9 节 |
| S5 文字、描边与抠图 | 中 | 按第 8 节先收口 S4 操作，再分文字、描边、选中图片抠图三个批次；另列废弃贴纸清理，不迁入新模块 | 字体/颜色恢复；取消与确认；请求失败可重试；弹层不重叠；不开放隐藏图库；废弃代码无残留消费者 | 文字/描边/抠图 UI 与操作 Hook 已迁移接线；页面级闭包进一步收窄及设备验收待完成，见第 9 节 |
| S6 保存、提交与导航 | 高 | export/save/navigation/submit 各自持有事务与生命周期，页面只组装 | 最新状态导出；失败解锁；保存重开；提交≠下单；单/双层印刷图齐全 | A–F 代码与自动测试已完成，整体设备验收待完成，统一见第 11 节 |
| S7 新领域替换与清理 | 高 | 后续功能重构已移至独立任务文档 | 见 [S7 A–F](./s7-domain-refactor.md) 及 G/H/I 文档 | 当前状态以总入口为准 |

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

历史留痕格式：日期、步骤、变更功能、遗留旧依赖、验证命令/设备/结果和回退位置。本文已归档，后续交付更新对应 S7 任务文档；不将“代码迁移”与“人工验收通过”混为一项。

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

## 8. S4 收口与 S5 子任务（2026-10-10）

本节定义任务边界；2026-10-10 首批代码交付与剩余项见第 9 节，不代表设备验收通过。执行顺序：S4-A → S4-B → S4-C → S5-A → S5-B → S5-C；废弃清理 D1 可单独交付，D2 随 S7 存储/画布替换执行。每批只修改对应功能、接线、测试和必要文档，保留中文注释与独立留痕。

### 8.1 S4 操作也必须按功能拆分

图层面板只展示列表和排序/删除按钮；旋转、翻转、复制来自精调画布、刻度尺或选中工具条，不应全部塞进图层面板组件。与文字、描边采用同样的“UI + 操作 Hook”边界，但不按每个按钮建一个 Hook，也不创建通用插件或命令总线。以下路径是拟定交付位置，不是当前文件清单。

| 子任务 | 优先级 | 交付与边界 | 可验证结果 | 状态 |
| --- | --- | --- | --- | --- |
| S4-A 变换操作 | 高 | `workspace/transform/use-transform-editor.ts` 组织拖动/缩放/旋转/翻转与刻度尺操作；相关 UI 放 `workspace/components/`。继续调用旧领域的 begin/update/finish，不重写画布手势与领域事务 | 无选中时禁用；只编辑活动场景；缩放保持中心与比例；旋转后翻转不丢临时 transform；手势结束沿用原事务提交；历史栈不作为新模块能力 | 首批代码已接线；设备验收待完成，见第 9 节 |
| S4-B 图层操作 | 高 | `workspace/layers/use-layer-editor.ts` 组织选择、复制、删除、置顶/置底；面板与工具条共用同一操作入口。从 index.tsx 移出回调，不复制仓储状态 | 复制沿用 24 层预算；排序不丢层；删除保留先写回、关闭面板/清选中、下一帧回总览的原时序；首尾动作与旧 UI 一致 | 面板与操作 Hook 已接线；设备验收待完成 |
| S4-C 接线与有效操作回归 | 高 | index.logic.ts 组装操作 Hook 与视图参数；撤销/重做无 UI/消费者，列 D3 废弃清理，不迁入新模块 | 覆盖变换→翻转→复制→排序→删除；保留手势事务与临时 transform 提交；保存重开与输出一致 | 已接线与自动测试；设备验收待完成 |

操作 Hook 接收现有领域回调、选中元素和页面锁，只持有本功能必要的局部交互状态。草稿/资产/选中态仍来自同一个 useDiyEditor；`index.type.ts` 收窄视图契约；没有远端请求的基础操作不制造 API。S4 必须记录代码完成与设备验收两个状态，面板迁移不等于 S4 完成。

### 8.2 S5 文字、描边与抠图分开交付

| 子任务 | 优先级 | 来源与拟定交付 | 验收重点 | 状态 |
| --- | --- | --- | --- | --- |
| S5-A 文字 | 中 | 从旧 workspace/text 迁入 `workspace/text/`：use-text-editor、字体 sheet、颜色 sheet、键盘输入；逐项接线，再移除对应旧路径依赖 | 默认字体与异步字体加载；内容、字号/字重/颜色回写；键盘升降；取消/确认与保存重开；字体/颜色弹层互斥 | 首批代码已接线；设备验收待完成，见第 9 节 |
| S5-B 描边 | 中 | 从旧 workspace/outline 迁入 `workspace/outline/`：use-image-outline-editor 与 sheet；保留预览和确认写回边界 | 图片/抠图适用范围；粗细/颜色预览；取消恢复原值；确认一次写回；切选中对象不把旧预览写给新图层 | 首批代码已接线；设备验收待完成，见第 9 节 |
| S5-C 选中图片抠图 | 中 | 从旧 workspace/cutout 迁入 `workspace/cutout/`：use-selected-image-cutout 与结果对话框；从 index.logic.ts 拆出本功能编排。数据访问经既有 index.api.ts 窄边界，不改远端契约 | 只处理选中 image；处理中锁定；成功后确认才写回；失败/取消不破坏原图；重试；请求返回时对象已变化的处理保持原规则；弹层互斥与返回缩放态 | 首批代码已接线；设备验收待完成，见第 9 节 |

三个批次复用 S4 的复制/删除/变换入口，不在文字、描边或抠图 Hook 中各写一份。页面锁、选中切换、临时预览清理的原执行顺序不得机械打散；每批对照旧实现并添加该功能行为测试。仅迁文件不算操作层拆分完成。远端字体、抠图请求继续原 API/领域通道；S5 不改 schema/key、预算、导出算法、iOS 画布或订单。

### 8.3 废弃功能删除批次

贴纸和旧抠图图库是明确废弃项；其他隐藏/未引用模块只列候选，确认职责和消费者后再删，不能以“入口隐藏”推断全部废弃。有效抠图仅保留用户上传图片后，在当前图片弹窗通过接口处理、预览并确认写回；不保留独立图库收藏/复用流程。

- **D1（高，独立清理批次，待实施）**：清点贴纸面板、预设/分类仓储、创建入口、专用工具栏图标与仅为贴纸存在的资源/请求。当前 DiyStickerPanel、addStickerElement 均未发现业务调用；删除前再查全仓消费者，确认后删除这些生产路径及无消费者的专用代码，不复制到新目录、不留空壳转发。共享 API、资源或工具存在其他消费者时保留。每批记录准确删除清单与恢复方式；不删除设备上的草稿、素材或账号数据。
- **D2（高，S7 同批，待实施）**：清理 DiyStickerElement/贴纸联合类型、工厂函数、画布/SVG、图层缩略图、翻转缓存、导出中的贴纸分支，以及旧目录剩余专用资产。当前 v2 草稿与旧画布仍可能消费 sticker 元素，不能在 D1 顺手删掉解析/渲染/导出分支让已有内容静默消失；新领域不支持贴纸且不迁移旧草稿，届时连同旧消费者一起移除，不保留永久兼容层。
- **D3 撤销/重做（高，旧 diy-editor 领域重构时删除，待实施）**：undo/redo、canUndo/canRedo 与图标无 UI 入口/业务调用，不作为 S4/S5 验收能力。重构 use-diy-editor 时删除 historyPast/historyFuture、历史栈推送/重置、30 份克隆快照、对应方法/导出、图标及失效注释；全仓复查后删除无消费者的历史专用选项。必须保留草稿修改所需 nextDraft 克隆、gestureSnapshotRef 等手势事务快照、取消/提交逻辑、临时 transform 与翻转的原子合并、自动保存和预览/印刷图失效；不能把“撤销历史”和“手势事务”一并删除。本轮只记录删除任务，旧领域未修改。
- **D4 抠图图库（高，分两批清理）**：新工作区已移除 DiyCutoutPanel、DiyCutoutResultSheet、图库状态/延迟选图/登录引导回跳和图库结果阻塞门禁。旧页面用于回退，其图库 Hook、仓储、API 和裁剪 cutout 模式仍有消费者，待 S7 连同旧调用链删除；共享 API 必须确认无其他消费者。不能删除 useSelectedImageCutout、当前图片接口、确认写回事务及有效 cutout 元素渲染/导出。不清理设备素材或用户数据，不声称全仓图库代码已删除。
- **删除验收**：全仓搜索无运行时代码引用已删除的符号/路径；新增回归保证有效图片/文字/抠图仍能创建、编辑、保存和导出；D1 阶段验证含 sticker 的 v2 草稿仍可读取与显示，D2 验证新领域不再创建/接收贴纸元素且旧消费者已退出。检查远端设计/订单仍使用原导出纹理，不因删除编辑能力破坏展示。删除依赖包须证明无其他消费者，原生依赖变更另外立项。

### 8.4 每批交付与回退

- 留痕包含子任务 ID、文件职责、遗留旧依赖、中文注释、测试命令/结果、设备结果与精确回退点。回退 S4/S5 操作迁移时只恢复对应 UI/Hook 导入及接线；旧页面只在迁移期保留，最终删除仍遵循 S7 门禁。废弃清理与迁移分开记录，不能声称清理后的旧页面仍保留贴纸功能。
- 自动检查：该功能迁移对照/行为测试 + `npx tsc --noEmit` + `npm run lint` + `git diff --check`；源码对照不是原生功能验收。
- 设备检查：单双层 × 裸壳/磁环，覆盖活动场景门禁、操作后选中框、文字/描边/抠图往返、保存重开、最新预览与印刷图；游客和短信登录回跳不变。缺少设备工具则明确“待验收”，不标 S4/S5 全部完成。

## 9. S4/S5 首批代码交付（2026-10-10）

- S4：新增 workspace/transform/use-transform-editor.ts，承接刻度尺值/比例中心缩放、旋转、模式切换、双击铺满与旧领域手势/翻转入口；新增 workspace/layers/use-layer-editor.ts，承接活动场景选择门禁、复制/排序入口、统一删除、面板先选中后操作和末层下一帧回总览。index.tsx 不再持有这些操作闭包，画布宿主未改。
- S5：迁入 workspace/text/（Hook、字体/颜色 sheet、键盘输入）、outline/（Hook 与 sheet）、cutout/（选中图片抠图 Hook 与对话框），正式工作区接线到新目录，不再依赖旧 workspace/text、outline、cutout。字体数据通过 index.api.ts 复用旧仓储；抠图仍通过领域事务回调注入，不新增请求。中文注释说明局部草稿、异步门禁、确认写回与旧依赖。
- 文字字体/颜色与描边预览归入各自操作 Hook，只在元素 ID 一致时提供预览；抠图状态类型统一在 index.type.ts。移除 workspace-dialogs.tsx 中已迁出的重复抠图 UI，其离开确认弹层保留。
- 剩余边界：自动选中、选中切换的工具高亮、键盘页面编排和抠图结束返回缩放的跨功能协调仍在 index.logic.ts；本批保留其原顺序，未宣称主工作区全部收窄。旧领域、旧画布、旧页面、v2/key/24 层、预览/导出契约与 S6 队列不变；贴纸 D1/D2 和撤销/重做 D3 未执行删除。
- 自动验证：operation.test.mjs 执行真实 Hook 闭包，覆盖缩放中心/比例、旋转、无选中、临时变换、场景门禁、先选再排序、末层删除帧顺序、文字/描边取消与目标 ID 防串写、字体失败重试、抠图确认写回。feature-migration.test.mjs 对照八个 S5 文件的函数/JSX/事件；只允许预览派生/返回字段移入 Hook，布局与异步流程保持原实现。迁移期测试随旧代码退出调整/移除。
- 命令：node --test components/screens/craft/diy/image-crop/migration.test.mjs components/screens/craft/diy/workspace/*.test.mjs components/screens/craft/diy/workspace/components/layers-panel.migration.test.mjs；npx tsc --noEmit；npm run lint；git diff --check。24 项测试与 TypeScript 通过，Lint 0 错误/19 个既有警告，新目录无新增警告，diff 检查通过；操作驱动器不是 React/原生生命周期验收。影响报告脚本不存在，已手动沿调用链检查。
- 设备验收待完成：工具清单无 mcp__node_repl__js / Computer Use，无截图/录像；单双层 × 裸壳/磁环的选中框/翻转/键盘/字体/描边/抠图/保存重开/最新输出，以及游客和短信回跳均需真机或模拟器验证。禁止据自动测试标记 S4/S5 功能验收完成。
- 回退：第 5 节的新入口改回旧 workspace 可同时回退 S4/S5，不清草稿、不改路由、不重建原生包。旧 workspace 和旧功能目录原样保留；本轮仅删除新 workspace 内重复的抠图 UI，已迁入 cutout/，可从旧对话框恢复，无设备数据删除。

### 9.1 S5 独立留痕补录（2026-10-10）

原第 9 节已有 S4/S5 合并交付记录，第 8.2 节也有状态，但缺少按 S5 子任务检索的独立记录。本节补录已有实现，不代表本批重新实现或新增设备验收。以下路径均相对 components/screens/craft/diy/workspace/。

| 子任务 | 已迁移文件与职责 | 依赖与验证 | 当前状态 |
| --- | --- | --- | --- |
| S5-A 文字 | text/use-text-editor.ts 管理文字临时样式与确认/取消；text/text-font-editor-sheet.tsx、text/text-color-editor-sheet.tsx、text/text-keyboard-input.tsx 承载字体、颜色、输入 UI | index.api.ts 复用字体仓储；后续 text/use-workspace-fonts.ts 的依赖优化另见第 10 节；operation.test.mjs 覆盖颜色取消与字体加载失败重试 | 已接线，设备键盘/字体/保存重开待验收 |
| S5-B 描边 | outline/use-image-outline-editor.ts 管理描边临时值和目标；outline/image-outline-editor-sheet.tsx 承载描边 UI | 复用旧领域更新命令；operation.test.mjs 覆盖取消与切换目标 ID 防串写 | 已接线，设备粗细/颜色预览、确认与保存重开待验收 |
| S5-C 当前图片抠图 | cutout/use-selected-image-cutout.ts 管理请求结果及确认边界；cutout/selected-image-cutout-dialog.tsx 承载结果弹窗；index.type.ts 定义状态契约 | 注入旧 cutoutSelectedImage/confirmSelectedImageCutout，确认才写回；operation.test.mjs 覆盖确认写回；不新增图库或 API | 已接线，设备请求失败/取消/重试及保存重开待验收 |

- 共同对照：feature-migration.test.mjs 对八个迁移文件进行函数/JSX 对照，并检查新工作区不依赖旧 S5 目录；本节引用原交付验证，不把自动测试当成原生验收。原验证命令与结果见第 9 节，最近代码批次验证结果见第 11.3 节。
- 未迁边界：index.logic.ts 仍负责工具高亮、选中切换、键盘及抠图结束回缩放的跨功能协调。旧领域/仓储/画布未替换；当前图片接口抠图保留，废弃图库残留按 D4 清理，贴纸 D1/D2、撤销/重做 D3 留待 S7/旧领域重构。
- 中文注释与回退：已迁 Hook 注释说明局部预览、异步门禁与确认写回，后续新增/修改同样执行第 8.4 节要求；仅回退相应功能的 UI/Hook 导入和接线，整体入口按第 5 节切旧页面，不清草稿。

## 10. 工作区收窄、重叠选中修复与性能审查（2026-10-10）

- 职责拆分：index.tsx 从本批开始时 905 行降至 514 行，底部工具区迁入 components/fine-editor-toolbar.tsx，隐藏导出视图迁入 components/workspace-export-canvas.tsx；index.logic.ts 从 1919 行降至 1261 行，串行截图队列、同步草稿快照、就绪/超时/重试与 finally 卸载迁入 use-diy-export.ts（406 行）。行数仅衡量职责收窄，不代表性能提升。主逻辑剩余保存/离开/提交/预览事务按 S6 后续子批次拆，选图按 S3 拆，避免为了低于 1000 行打散高风险闭包或新增重复状态。
- 点击 bug 根因：选中图片的手势浮层固定 zIndex/elevation=10000，压过视觉上置顶的文字；旧命中层还按平台/元素类型分组。旧共享 diy-editor-canvas.tsx 改为底→顶混合命中顺序，命中目标与浮层同一宿主，浮层跟随选中元素的层级，保留旋转/偏移/常驻目标及双端点击时机。修复同时影响新旧工作区，不是 S7 画布重写。
- 已修性能问题（中）：use-workspace-fonts.ts 按 draftId 和去重字体集合恢复缓存；移动、改色、选中不再重复启动字体恢复及异步刷新，草稿/集合切换后忽略旧回调。不改变字体仓储、字体列表重试或导出契约。
- 已清新工作区图库接线，具体残留与删除边界见 D4。用户上传图片→选择图片抠图→接口处理→弹窗预览→确认/取消仍是有效流程。

### 10.1 后续性能债与优先级（不是已测得的设备耗时）

| 优先级 | 代码证据/风险 | 后续任务与验证 |
| --- | --- | --- |
| 最高 | 大图解码、线稿 Alpha 解析、首次手势准备可能阻塞加载/拖动；高分辨率截图有内存峰值风险 | S0/S7 固定素材记录首次可操作时间、JS 阻塞与内存峰值，验证单双层 × 裸壳/磁环，不在没有设备测量时认定具体瓶颈 |
| 高 | 废弃撤销历史仍在旧领域修改时克隆并持有最多 30 份草稿快照 | S7 执行 D3；删除历史栈但保留 nextDraft 与手势事务快照，比较编辑/保存/取消和内存 |
| 高 | 预览前仍需串行多次 captureRef，迁出文件没有减少截图次数或等待 | S6/S7 测量截图各阶段耗时/失败恢复；优化必须守住最新快照、单/双层印刷图与预览一致性，不并行抢用同一隐藏画布 |
| 中 | Android 翻转变体 effect 依赖 requests 数组，草稿/临时 transform 变化可能重启异步任务和 Map 更新；磁盘缓存只减少实际转码 | S7 用稳定请求键与结果相等判断消除无效任务，验证翻转后立即确认/预览/导出、换草稿及失败重试，不在本批扩改缓存领域 |

### 10.2 验证与回退

- 自动检查：28 项迁移/行为/回归测试通过，TypeScript 通过，Lint 0 错误/19 个既有警告；本批未暂存 diff 空白检查通过，原已暂存 text-font-editor-sheet.tsx 第 25–26 行存在尾空白，本批未覆盖其改动。新增测试执行实际字体 Hook 的依赖/清理逻辑和画布命中派生表达式，并检查实际 JSX 宿主层级；原布局展开对照覆盖新工具区/导出视图，导出闭包继续与旧版语法树对照。这些检查不替代原生触摸/截图验收。
- 设备待验：当前无 Computer Use / node_repl 工具，未取得截图/录像。iOS/Android 验证图片与文字交叠、两种排序、先选图片再点置顶文字、先选文字再点图片、旋转/翻转/拖动、隐藏/非活动场景；另验字体恢复、抠图成功/失败/取消、保存重开和最新预览/单双层输出，游客与短信登录回跳。不得标记设备验收完成。
- 回退：新工作区拆分/图库清理可按第 5 节切回旧页面；共享点击修复仍作用于旧页面，回退该修复须单独恢复 diy-editor-canvas.tsx 本批 diff。原旧文件、持久化/schema v2/24 层、原生包与用户数据均保留；没有删除设备数据。

### 10.3 导出目录归属与 Android 首次点击防护（2026-10-10）

- 目录归属：S6-A 已将实际 Hook 归档到 workspace/export/use-diy-export.ts，旧路径不留转发；WorkspaceExportCanvas 仍在 components/。save/export 与后续 Hook 的目录判断统一见第 11.2 节，交付与验证见第 11 节。
- 两个问题必须区分：旧 androidHitTargetElements 针对 SVG 虚拟命中/Responder 时序及首次创建原生目标可能导致的“第一次点不到、第二次才能选中”；本批针对图片选中浮层固定最高层挡住置顶文字。删除旧变量名只是将其职责合并为 hitTargetElements，不表示旧防护无效或首次点击问题已设备验收。
- 保留机制：真实 Pressable + collapsable=false；可见活动场景的命中目标用 element.id 稳定 key 常驻，选中只改变 pointerEvents/disabled，不按 selectedId 过滤；Android 仍用 onPressIn 按下即选中；选中浮层继续使用 persistedOverlayElementRef 常驻机制。只在场景/可见性/元素本身变化时增删目标。拖拽仍由选中浮层处理，不承诺按住未选素材立即拖动。
- 变化及残余风险：新混合命中层覆盖 iOS 与 Android 的活动场景元素，包括非 SVG 绘制分支；新宿主与排序改变了原生触摸树，冷启动/首次上传/Fabric 提交时序及平台 zIndex 命中仍需设备验证。代码保留防护并不保证未来不会回归，源码测试不证明原生行为。S7 统一 SVG 时必须明确保留或以设备证据替代上述机制，不可只依赖 SVG onPress，也不可因元素被选中而卸载其原生命中节点。
- 设备验收门禁：Android 冷启动首次上传后立即点选；点空白失焦后一次点击恢复；两张图片及图片/文字来回选中；两种置顶顺序与重叠；旋转/翻转后点选；切后台恢复及单双层场景切换。记录第一次点击是否选中，不以连点成功代替验收；iOS 同步验收混合排序与拖拽/双击铺满。若首次点击再次失败，先检查原生节点是否重建、命中层级/坐标及提交时序，不能通过强制延迟或双击重试掩盖。无设备结果前保持“保留防护、待验收”。

## 11. S6 保存、提交与导航：统一进度与留痕

更新日期：2026-10-10。**A–F 代码与自动测试已完成；S6 整体设备验收未完成。下一步：按本节补双端回归，再进入 S7。**

本节统一维护 S6 计划与交付，替代原第 11–13 节。后续只更新对应进度行、统一验证结果与风险，不再按 S6-X 追加章节或重复命令。本轮按用户要求接续 C→F，未扩展到领域/画布重写。路径相对 components/screens/craft/diy/workspace/。

### 11.1 任务与交付追踪（均高优先级）

| 批次 | 文件与职责 | 状态 / 交付留痕 | 核心验收与剩余项 |
| --- | --- | --- | --- |
| A 导出归档 | export/use-diy-export.ts；消费者 index.logic.ts、components/workspace-export-canvas.tsx | 2026-10-10 已迁移，无旧路径转发；四个截图闭包与旧版一致；export/export-queue.test.mjs 新增 2 项，当时全套 30 项通过 | 已测串行、参数/结果透传、失败后已排队和新任务继续；就绪/超时、finally 卸载与原生截图待补验 |
| B 保存事务 | save/use-workspace-save.ts 持有 handleSave、手动锁/loading、1000ms 最小反馈及成图检查；页面注入唯一截图入口和旧 saveNow | 2026-10-10 已接线；save/workspace-save.test.mjs 新增 10 项，全套 40 项通过；migration.test.mjs 对照迁出闭包，仅归一化中文日志标题 | 已测截图中/反馈期防重复、重渲染、成功/失败解锁、无 loading 语义、平台重试/格式、空结果、单/双层完整性、参数透传；设备保存重开待验 |
| C 预览导航 | navigation/use-workspace-preview.ts：预览请求、ref/token、loading 与 focus 失效 | 2026-10-10 已接线；navigation 测试覆盖 6 项预览分支 | 背景门禁、重复点击、实时纹理/sessionId、失焦排队/截图、旧任务锁隔离、会话失败、旧图降级及磁环契约；设备待验 |
| D 返回与精调确认 | navigation/use-workspace-leave.ts：精调/离开确认、弹窗、Android 返回监听；共享忙状态由页面注入 | 2026-10-10 已接线；navigation 测试覆盖 5 项返回分支，精调闭包另做迁移对照 | 成功才返回，失败留编辑；隐藏图层/无内容、无改动、取消、无 back 回 /home、Android 分派与焦点监听清理；设备待验 |
| E 提交制作 | submit/use-workspace-submit.ts：提交请求/事务、缺前景确认、卸载守卫与同步防重锁 | 2026-10-10 已接线；submit 测试新增 6 项 | 空设计/忙状态门禁、缺前景取消/确认、同帧防重、截图→保存→draftId 导航、分阶段失败解锁、三阶段卸载；不创建或支付订单，设备待验 |
| F 生命周期收口 | AppState/pending/task 归 save；提交重试取消 ref 归 export，不再由页面管理 | 2026-10-10 已收口；checkpoint 新增 5 项，submit-retry 新增 4 项 | active/交互后保存、选图/忙状态门禁、排队后复查、订阅/任务清理、旧回调屏蔽、重试耗尽/等待中取消；已开始截图/写入不可撤销 |

### 11.2 目录与共享边界

- **建议继续按功能归类，不新增 workspace/hooks/ 汇总 save/export。** text/outline/cutout 已将 UI 与操作 Hook 就近放置，export/save 的 Hook 与测试同样就近；根 index.* 只组装与协调。局部 hooks/ 并非禁止，但当前只有文件归类收益，不值得再次搬迁。页面专属截图/保存不放项目级 hooks/ 或 features/，前者用于跨页行为，后者拥有领域真值。
- C/D/E 三个事务 Hook 已放 navigation/、navigation/、submit/；F 收口到已有 save/export，不为步骤编号新建 Hook。closeAllEditorPopups、reloadDraft focus、统一领域错误提示、文字键盘/工具高亮仍由页面协调；选图操作属于 S3。index.logic.ts 本轮由 1173 行降到 762 行，仅表示职责收窄，不代表性能提升。
- submitting、leaving、fineEditorConfirming 仍归页面：工具面板与保存检查点也读取它们；各事务只注入同一状态/setter，避免 Hook 间循环依赖。预览 loading/token、确认弹窗与事务专用锁归各自 Hook，不额外复制领域状态。
- 页面只组装一份领域 Hook、一份导出队列及各事务 Hook。通过参数/ref/回调注入同一 handleSave/截图命令，不复制草稿、重复订阅或互相调用 Hook；保留初始化/cleanup 顺序、完整依赖及中文配置/异步门禁/写回注释，诊断标题中文。
- 同一离屏画布只有一个 exportQueueRef；同步草稿读取时点、输出尺寸/顺序、就绪/超时/finally 卸载不变，不声称多图事务已有统一版本快照。保存/提交不拿旧图兜底；预览保留旧实现的实时截图失败后使用已保存图片/产品底图降级，不混同为提交策略。保存成功需预览和 printImg1（双层另需 printImg2）；单层订单第二张定位图仍由原下游提供，两张上传规则不变。
- 手动锁仅限制 showLoading !== false，最小 1000ms 反馈结束才释放；重复手动调用返回 undefined，保存失败返回 null。showLoading=false 的精调/离开/后台保存不获得也不受此锁限制。原 UI 不消费 manualSaveLoading，本次未增加反馈 UI；这些锁/状态与预览 ref/token **不是全局互斥**，迁移不得擅自合并。
- nativePickerActiveRef 由 S3 控制、保存生命周期只读；预览 token 启动/失焦失效/返回复位归同一负责人。继续复用旧领域/仓储/画布/view-shot，不改路由、持久化 key/schema、原生、生成资源或用户数据，不混入 S7 SVG/历史栈/废弃模块清理。

### 11.3 统一验证与未解决风险

- 最近代码批次：S6-C～F（2026-10-10），66 项测试通过（原 40 + 本轮 26），TypeScript 通过，Lint 0 错误/19 项既有警告，diff 检查通过。测试执行生产闭包/完整 Hook，替换 React/截图/存储/时钟边界；test-utils/hook-harness.mjs 手动推进 effect/focus/cleanup，不是 React 调度器。平台重试/格式加载生产配置，等待可控，不证明原生时序、实际 React 挂载卸载或磁盘持久化成功。
- 每批执行以下命令并更新实际结果；根 glob 不覆盖子目录。scripts/impact-report.sh 缺失，当前以调用链搜索与差异审阅替代影响检查。

  ~~~bash
  node --test --test-reporter=dot components/screens/craft/diy/image-crop/migration.test.mjs components/screens/craft/diy/workspace/*.test.mjs components/screens/craft/diy/workspace/components/layers-panel.migration.test.mjs components/screens/craft/diy/workspace/export/*.test.mjs components/screens/craft/diy/workspace/save/*.test.mjs components/screens/craft/diy/workspace/navigation/*.test.mjs components/screens/craft/diy/workspace/submit/*.test.mjs
  npm run lint
  npx tsc --noEmit
  git diff --check
  ~~~

- 设备待验收：无技能要求的 Computer Use/node_repl，未操作模拟器，无截图。统一覆盖单双层 × 裸壳/磁环的编辑/翻转后立即保存或预览、精调/离开确认、缺前景确认、保存重开、失败恢复、后台恢复/相机相册取消、重复点击、最新纹理/两张印刷图和游客/短信回跳；另验第 10.3 节 Android 首次点击。代码通过不得标记 S6 整体验收完成。
- 本轮行为修正（不是纯迁移）：①预览排队执行前/失败提示/finally 检查 token，旧任务不跳转也不释放新锁；②后台检查点执行前重查 active/选图/忙状态，忙状态变化与卸载取消排队任务，代次守卫屏蔽取消后晚到回调，pending 保留供恢复/忙状态解除续接；③提交同帧同步防重，卸载后不启动后续持久化/提示/导航，截图重试在每次开始前检查取消，覆盖等待期卸载。分别由 navigation、checkpoint、submit 与 submit-retry 测试覆盖。
- 待补与风险：无 loading 保存与手动保存/提交仍可能交错，未建立全局互斥；精调/离开仍用原 state 门禁，未宣称同帧防重或卸载取消已全面覆盖。ref 门禁解除本身不触发渲染，未执行的后台检查点可能延到后续 active/相关状态变化。已开始的 captureRef/领域写入不可取消或回滚，多图不是统一版本快照。画布就绪/超时/finally 卸载的完整原生验证、高分辨率内存与多次截图耗时仍待 S7，见第 10.1 节；拆目录/Hook 不代表提速或降内存。

### 11.4 统一回退规则

只回退本批 Hook/导入/接线及对应测试，不撤销其他批次、不清草稿。A 搬回导出 Hook 时同步两个消费者/路径；B 搬回保存事务/状态/helper 并保留 A。C–F 回退时把 navigation/submit 闭包及 focus/Android 监听放回 index.logic.ts，同时把 AppState/pending 与导出取消 ref 的 effect/接线放回原页面位置；同步迁移测试的读取位置。行为修正独立于迁移：回退会失去 token 隔离、检查点复查/取消、提交防重/卸载与重试等待期取消，应明确复测。整体入口按第 3 节切换三个导出；共享画布修复须单独回退，切旧入口不会撤销该修复。
