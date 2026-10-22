# DIY 重构：验证与验收

### 2026-10-22：白边、缺场景提交与磁环一致性

- 范围：SVG 主图移除重复内圆角裁切；双层仅背景或仅前景均可预览，提交时确认缺失场景按透明制作；磁环依款式显示并纳入成品合成；总览和占位不应用精调参考透明度。制作/展示缓存分别升级至 `print-v6-ring` / `preview-v4-ring`。当前规则见 [接口契约](./interfaces.md#3-导出契约featuresdiyexport)。
- 归属：`features/diy/document` 查询、`features/diy/export` 版本、共享 SVG 画布、workspace 编排及首页预览/提交。上游仍为草稿场景、款式和模板资源，下游为预览会话、制作文件及订单确认。未改 API、存储键、草稿 schema、原生模块或 Viewer 源码。
- 本次相关自动回归 71 项全部通过，覆盖透明缺场景确认/取消、重复提交、空内容门禁、预览会话、磁环层序、总览透明度、SVG 裁切和导出缓存失效。修正透明度测试草稿漏设 `activeScene` 的数据问题；生产精调逻辑不变。
- `npm run lint`：0 错误、19 条既有警告；`npx tsc --noEmit` 通过；工作区及暂存区 `git diff --check` 通过。
- 扩展执行完整 DIY 回归时，`workspace/migration.test.mjs` 的“顶部栏与可视区展开后布局一致”失败：仍查找 `DiyLayersPanel.onBringLayerToFront` / `onSendLayerToBack`，现有旧页面使用 `onMoveLayerUp` / `onMoveLayerDown`，新页面由面板封装；HEAD 已存在该接口不匹配。本次保留范围，不声明全量通过。
- `scripts/impact-report.sh` 缺失，已按 diff 与调用方人工核查。当前工具目录无技能指定的 `mcp__node_repl__js` / Computer Use，未运行 Simulator 交互、游客/短信回跳或获取本轮 UI 截图。双端待补：四角白边、缺背景/缺前景透明提交、磁环显示与成品图、参考透明度、保存重开。自动测试不替代设备验收，未执行真实支付。

```bash
node --test components/diy-canvas/canvas-svg.test.mjs components/screens/craft/diy/workspace/navigation/navigation.test.mjs components/screens/craft/diy/workspace/submit/submit.test.mjs components/screens/craft/diy/workspace/workspace-regression.test.mjs features/diy/document/preview-queries.test.mjs features/diy/export/snapshot.test.mjs
```

### 2026-10-21：本次提交范围与检查入口

- 提交范围：共享 SVG 正式透明导出及制作版本失效、抠图改色/复制闪烁与轮廓输入优化、文字 0–2 六档描边和“样式”文案、改色/字体/字重保留缩放、iOS 文字键盘外部点击收起。
- 自动检查：相关回归共 221 项通过，`npx tsc --noEmit` 通过，`npm run lint` 无错误（19 条既有警告），`git diff --check` 通过。复现命令：

```bash
node --test features/diy/document/*.test.mjs features/diy/editor/*.test.mjs features/diy/image/*.test.mjs features/diy/export/*.test.mjs components/diy-canvas/*.test.mjs components/screens/craft/diy/workspace/*.test.mjs components/screens/craft/diy/workspace/text/*.test.mjs components/screens/craft/diy/workspace/export/*.test.mjs components/screens/craft/diy/workspace/save/*.test.mjs
npm run lint
npx tsc --noEmit
git diff --check
```

- 实测与限制分别见下方 SVG 记录、[抠图专项](./cutout-render-flicker.md)和[文字专项](./text-outline.md)。最新 Android 六档及样式入口、双端放大后改色/换字体、iOS 空白收键盘的真实触摸回归待补；设备问题没有按测试通过处理。
- 不改变 G4/S7-G、H5 与完整游客/短信、单双层四组合的验收门禁；没有执行真实支付。提交记录使用 Git commit 正文保存范围、根因、验证命令及剩余设备项。

### 2026-10-21：统一 SVG 正式透明导出专项

- 正式 `WorkspaceExportCanvas` 改接原图 SVG，以可见 SVG 的文字基线/行距/变换为准；`print-v5-svg` 拒绝复用旧 RN 成图。共享宿主 native 默认和 RN 实现保留给兼容消费者及回退。
- Android 2509FPN0BC（7f4e5881，定向 ADB）与 iOS 27.0 / iPhone 18 Pro（Device Hub 实时 AX 操作）各导出 15 张 PNG：RN 原图/SVG 原图/可见 SVG 预览 × 图片/孔洞抠图/文字/双层出血/高清原图。常规 440×920，高清 1760×3680，高清源 2048×3072。两端文字样本 SVG 原图与预览 RGBA 完全一致；镜像可见，无丢层。常规样本 Alpha 差异 Android 图片/抠图/双层为 8/259/203 像素，iOS 为 3/5/2，仍有栅格采样与轮廓离散差异。高清原图保留比 1024 预览更多细节，不声明所有图片逐像素相同。
- 双端真实双层磁环草稿均完成首页提交制作→订单确认→返回首页，落盘 `print-v5-svg`；iOS 背景 16 层/前景 1 层，两张 PNG 1886×3902；Android 背景 3 层/前景 1 层，两张 PNG 1742×3586；均含 Alpha。未支付，不创建付款订单。
- 101 项画布/快照/串行导出/提交重试/保存专项通过；TypeScript 通过，lint 0 错误/19 项既有警告。正式接线回归覆盖单/双层 × composite/background/foreground，旧 v4 缓存拒绝复用。`scripts/impact-report.sh` 缺失，按调用方与回归矩阵人工核对。
- 临时审计路由和首页替换已移除。探针增加可见预览对照、高清样本、变体租约及屏幕倍率/最终尺寸归一化。图片与指标存于本地 [专项证据](./evidence/2026-10-21-svg-export/README.md)（evidence 目录按仓库规则忽略，不自动加入版本控制）。
- 透明 SVG 接线与专项完成；完整四组合、游客/短信回跳、所有字体字重、编辑/裁剪/保存重开与峰值内存未在本轮重跑。按既定安排交整体测试，不将 G4/S7-G 整体标记完成。以下旧批次“正式导出 RN”描述为历史状态。

### 2026-10-20 后续：H4 实际翻转回收与删除补试

- 正式导出仍 RN；SVG 固定比例基线与 RN Text / CoreText 的排版差异没有被本批修复，不标记 G4 完成。
- 新增 6 项生产回归：同图 X→Y→无翻转的派生链回收、共享来源不同版本并集及导出保护、废弃 native 晚到、删除失败自动补试与上限、重试前重新检查引用、资源 Hook 实际翻转 key/手势临时值/隐藏事务接线。完整 DIY 测试命令（rg --files features/diy components/diy-canvas components/screens/craft/diy | rg 'test.mjs$' | xargs node --test --test-reporter=dot）通过。
- npx tsc --noEmit 通过；npm run lint 为 0 error / 19 条既有 warning；旧领域引入门禁 494 个源文件 / 0 条外部引入。模拟器指定的 mcp__node_repl__js / Computer Use 不可用，本轮未操作设备或执行游客/短信 E2E。
- 待设备验证：同图多副本分别翻转、快速 X/Y/XY 切换、总览/精调交接、抠图描边、保存/重开、后台及高清导出。失败记录仅内存，进程强杀后孤儿治理、H5 和完整双端四组合仍待，不以自动回归代替像素/性能证据。

### 2026-10-20：总览取消淡出与文档纠偏

- 总览占位不再做 180ms 淡出，至少保留 480ms，画布及字体连续就绪 120ms 后直接移除。恢复提示一旦出现，保持至交接，避免提示→临时纹理→真实画布的连续切换；完整纹理及时就绪时仍可作为占位。
- 修改归属 workspace/components，仅影响总览显示交接；草稿 schema、持久文件、导出、订单和原生边界不变。上游继续使用画布节点就绪与字体就绪，下游截图目标不包含占位。
- 三份主文档移除本批 H4/G4 测试流水与设备操作摘要；专项证据保留在本文件。分层/业务文档只同步当前总览规则。
- 验证：本轮相关回归 17 项通过；TypeScript 通过，lint 0 错误/19 项既有警告。
- 本轮缺少技能规定的 Computer Use/node_repl 交互工具，未执行双平台游客/短信和总览视觉验收，也未获取本轮 UI 截图。simctl 设备列表仅用于纠正环境判断，不视为交互通过。scripts/impact-report.sh 不存在，按调用方及回归矩阵人工核对影响范围。

### 2026-10-20：H4 移除来源回收与 G4 Android 对照

- H4：可见画布按实际可见素材/模板 URI 持有租约；移除最后一个引用后清理该来源的 flip→preview→outline 派生链。共享来源、同帧切换及 effect 重放继续保护；隐藏截图/落盘等短事务保留无范围租约。原图、持久 previewUri 与模板不归临时缓存删除。排队任务按身份失效，已开始 native 任务排空后删除晚到文件；不重置串行队列。
- Hook 在请求集合变化时立即移除旧 URI，并以当前结果替换 map，避免 A→B（未完成）→A 读到已清理的 PNG。仍未实现活动来源的废弃 flip 版本逐个释放、进程强杀后扫描和删除失败重试；H4 整体仍待验收。
- Android 原生文件探针：A flip/preview 与 B preview 生成后，只保留 B，A 两张派生图消失、B 与两张原图仍在；释放 B 后其派生图消失。通过真实 image-manipulator / FileSystem 执行，不能替代手势及完整保存重开 E2E。
- G4：独立样本实际导出 RN/SVG 共 8 张 440×920 PNG，翻转及 Alpha 孔洞可见正常，文字基线和部分边缘仍有差异。正式默认保持 RN，不勾选 G4。证据及复现见 [像素对照](./pixel-comparison-2026-10-20/README.md)。
- 本轮 Android 定向 ADB 可触发交互；Computer Use 投屏已使用，但未完成完整 DIY/游客/短信流程。误把精调底部“×”当退出，删除现有草稿一层且自动保存；已停止操作，当前 JSON 备份在本机 /tmp/keaiji-draft-current.json，未找到可精确还原的原始快照。此记录不能作为 UI 验收通过。经用户授权临时关闭的 SwitchAccessService 已恢复原值并读回。
- iOS 当时未验收：expo run:ios 按旧 Simulator.app 入口解析失败。后续核查确认本机 Xcode 27.1 提供 Contents/Applications/DeviceHub.app（com.apple.dt.Devices），simctl 可读取正在运行的 iOS 27.0 / iPhone 18 Pro；不能据旧路径缺失判断模拟器不可用。未更改全局 Xcode 设置。Android 使用现有 Dev Client，无新增原生/Viewer 构建变更。
- 验证：完整 DIY 276 项与订单/提交/原生补丁边界 21 项，共 297 项通过。TypeScript 通过；lint 0 错误/19 项既有警告；旧领域门禁扫描 489 个源文件/0 条外部引入；diff check 通过。

### 2026-10-16：透明 SVG 原图导出分支

- 用户反馈（2026-10-16）：本次修改已在手机上简单测试，未发现问题；重构完成后统一由测试人员复测。未提供设备型号、平台及分支开关信息，此反馈不代表双端 SVG 像素或完整四组合验收通过。
- 完整 DIY 自动回归 **237 项通过，0 失败**（`rg --files features/diy components/diy-canvas components/screens/craft/diy | rg 'test.mjs$' | xargs node --test`）。`npx tsc --noEmit` 通过；`npm run lint` 为 0 错误/19 项既有警告；旧领域门禁扫描 460 个源文件、0 条外部引入；工作区及暂存区 `git diff --check` 通过。
- 新增实际组件/Hook 回归覆盖：默认 RN 与可选 SVG 的接线、无模板/微透明空白命中底色、原图 URI/独立比例/出血偏移、图片/抠图/贴纸三种镜像、图片与 Alpha 轮廓加载门禁、替换 URI 和缺失原图阻断、抠图换源首帧及晚到解析隔离。模拟原生 onLoad/JSX 与文件资源不证明真实透明 PNG 像素。
- 默认和正式工作区仍走 RN；SVG 仅为共享画布的显式验收分支。双端待验：临时传入 `transparentExportRenderer="svg"`，分别对单/双层背景/前景输出与 native 比对尺寸、四周 Alpha、出血、contain/cover、翻转/旋转、文字和抠图描边；保存/预览/返回/重开及游客/短信回跳。
- 当前工具目录缺 Computer Use/node_repl，未执行 Simulator 或设备交互；不勾选设备矩阵，不声称统一导出已完成或性能改善。实施与回退见 [G4](./steps/s7-svg-canvas.md) 和 [H](./steps/s7-export-preview.md)。

2026-10-16 手柄遮挡修复：选中主体维持图层顺序，删除/缩放/旋转手柄由独立顶层宿主承载，只有手柄热区拦截触摸。64 项画布/领域测试通过，TypeScript 通过，lint 0 错误/19 项既有警告，旧领域门禁 462 个源文件无外部引入；设备待验：两图重叠覆盖低层左上/右上/右下手柄，选中低层后分别删除、缩放、旋转，不能切到高层；点击手柄以外的高层图片仍应切选。iOS/Android、单/双层、旋转/失焦重选均需补验。当前无 Computer Use/node_repl，未运行 Simulator、截图或游客/短信回跳。

2026-10-16 S7-G3：几何 fallback 坐标改为全交互视口，补越界命中、临时显示变换及选中浮层上方原生命中防护。61 项画布/领域回归通过；完整自动回归 219 项中 216 项通过、3 项失败，三个失败均在隔离 HEAD 基线复现（文字输入/布局迁移等价断言、workspace-regression 缺少 text-layout 测试依赖）。TypeScript 通过，lint 0 错误/19 项既有警告，462 个源文件无旧领域外部引入。没有 Computer Use/node_repl，未运行 Simulator；双端首次点选、越界、重叠选中、保存重开及游客/短信回跳仍未验收。默认命中保持 pressable；geometry 尚未取得设备等价证据。

2026-10-15 S7-A：运行时统一 DiyDocument（DiyDraft 别名），仅 JSON 边界保留平铺 DiyStoredDraft；消费者、中文注释与文档已收口。完整自动回归 214 项通过，TypeScript 通过，lint 0 错误/19 项既有警告，diff 检查通过，459 个源文件无旧领域外部引入。新增字段完整往返/清空、原生/Web 存取及四组合订单/工厂输入契约验证。无 Computer Use/node_repl，未执行 Simulator；原生磁盘、真实截图/合成像素、游客/短信回跳及双端四组合设备矩阵未勾选。范围与回退见 [S7-A 记录](./steps/s7-domain-refactor.md#4-验证与完成标准)。

2026-10-14 S7-H2/H3：156 项相关回归全部通过（H1 基线 136 项，本批新增 20 项），TypeScript 通过，lint 0 错误/19 项既有警告，工作区与暂存区 diff 检查通过，450 个源文件旧领域外部引入为 0。代码已接入唯一导出队列、native 超时尾任务排空、后台/卸载代次取消、ready ID 隔离、写盘前签名及写盘中编辑补写、独立画质尺寸/场景预览计划、会话临时图清理与准备期交互锁。缺少 Computer Use/node_repl，未执行 Simulator/真机像素对照，本页设备矩阵不勾选；实现和剩余边界见 [H 任务](./steps/s7-export-preview.md)。

2026-10-14 S7-H1 首批：features/diy/export/snapshot.ts 固定整组导出的草稿深拷贝、原图 URI、工艺模式与截图顺序；工作区唯一队列在任务开始时取输入，合成/背景/前景共用同一快照，总览与精调隐藏画布不再读实时素材 map。截图返回前按商品/场景/素材签名拒绝过期结果，保存时间/派生成图变化不误伤。136 项相关回归、TypeScript/diff 通过，lint 0 错误/19 项既有警告。版本门禁止于截图返回，写盘交错与晚到回填、preview/print 解耦、SVG 导出及双端设备验收仍待完成；缺少 Computer Use/node_repl，未运行 Simulator。

2026-10-13 G4 描边/字体/滑块迁移：三组件去注释完整 AST 一致，正式消费者引用新实际实现；130 项相关回归、TypeScript/diff 通过，lint 0 错误/19 项既有警告；旧领域门禁扫描 442 个源文件、0 条外部引入。当前缺少 Computer Use/node_repl，未执行 Simulator 交互；整体完成后由测试人员补双端描边/字体/滑块、高清导出及保存重开，不以迁移等价性勾选设备矩阵。

更新日期：2026-10-14。本文是 S1–S6 整体回归与 S7 验收的统一入口；步骤进度只维护在 [总入口](./ui-operation-steps.md) 与对应 steps/ 文档。

2026-10-13 G4 主画布宿主迁移：canvas.tsx 实际持有主画布，正式精调/总览/隐藏导出直接接入；旧路径只兼容历史消费者。迁移前后去 import/注释的完整 AST 一致；130 项相关回归、TypeScript/diff 通过，lint 0 错误/19 项既有警告；439 个源文件旧领域引入为 0。用户确认此前手机问题简单测试通过，完整功能回归在整体重构后由测试人员执行。本轮未操作 Simulator（缺少 Computer Use/node_repl），不把迁移等价性当作双端验收。后续先 G/H，A–F 遗留后置；未交付 C 删除并发改动已撤回。

当前验收状态：用户反馈 S1–S6 真机比较后功能基本正常；尚未补齐双端四组合、游客/短信回跳和真实成图的完整证据。2026-10-13 后续问题修复批次的相关回归为 125 项通过，Lint 0 错误/19 项既有警告，TypeScript/diff 检查通过；不代表本文矩阵已通过。G 已部分接入，H 已接入可见 SVG 图片/翻转/蒙版/磁环的局部受控变体；H2/H3 的整组快照、保存版本保护及场景低清纹理代码已接入；下文统一 SVG 命中、完整素材变体仍待实现，已接入项也必须补双端设备证据。

> 验收策略（2026-10-10）：最终功能与 UI 结论以 iOS/Android 人工复测为准。自动测试只保留文档命令、20 图层上限、单双层导出映射、预览会话等低成本领域不变量；不要求为旧 UI 的每个弹层或手势堆叠快照/E2E 测试，重复或维护成本明显高于收益的测试文件可以在人工验收稳定后适当精简。静态检查和单元测试不得替代人工视觉与手势验收。

> 目标：证明“完全重写内部实现，但 UI、操作与功能不缺失”。回归以旧版的**视觉与行为等价**为准，不以代码相似度为准。
> 运行方式遵循 `.codex/skills/keaiji-simulator-e2e`、`.codex/skills/keaiji-diy-editor-e2e`（JS 改动复用现有 Dev Client + Metro；原生改动需重建）。

## 1. 验收基线（重构前必须冻结）

在动重构代码之前，先在 `main` 上产出并归档基线证据：

1. 固定 4 个样本草稿，覆盖工艺模式 × 材质规格的完整组合：无磁环单层、带磁环单层、无磁环双层、带磁环双层。优先使用同一款同时具备 `modelRingImg`、`modelCutterImg`、`modelCutterRingImg` 的机型。
2. 每个样本在 iOS 与 Android 上分别导出 `composite` / `printImg1` / `printImg2`，记录**像素尺寸**与关键区域截图。
3. 导出对应 `DiyDocument`（现 `DiyDraft`）JSON、全部素材文件与导出图，作为可重复导入的结构参照。
4. 录制编辑器主链路视频：进入 → 加图（相册/相机原图直接入画布）→ 拖动/缩放/旋转/翻转 → 文字 → 描边 → 抠图（显式入口才进入裁剪页）→ 图层排序 → 保存 → 预览 → 返回 → 重开。
5. Android 冷启动后进入带默认选中图层的编辑器并立即拖动：记录手势开始、首帧视觉更新、手势结束和最终位置提交时间，同时记录线稿资源读取、PNG 解压、Alpha 解码、内侧几何扫描和字体恢复的分段耗时。

基线是后续「等价」判定的唯一依据。人工复测必须逐项对照旧版页面布局、颜色与间距、顶部和底部工具栏、文字/图层/描边等弹层、按钮禁用与选中态、手势反馈、图层顺序、保存/返回/重开行为；未经对照不能以“新页面可运行”判定通过。

## 2. 辅助自动化检查（每个 PR 必跑）

2026-10-13 位置回退与首次多图闪烁后续：上一批局部 started 标志被 Babel worklet 转换按初值捕获，结束回调无法提交；即使 runOnJS(true)，自动转换仍影响 JS 回调闭包。六类识别器改用 event.oldState === State.ACTIVE 判断是否拥有事务。手势测试和 editor 组合测试执行生产 worklet Babel 插件，验证双场景图片移动、A→B→A、保存及重载保留位置。可见 SVG 首次等整批预览完成后挂载，不先挂大原图；生成预览后先读取尺寸预解码，二次进入可同步读已完成 URI 缓存。高清 RN 导出仍用原图。125 项相关回归通过，lint 0 错误/19 项既有警告，TypeScript/旧领域引入/diff 检查通过。Android 2509FPN0BC 两图移动及切回位置保留；首入录像经历一次短暂准备空白后图层整体显示，未观察到逐层持续闪烁；不能据单一样本声明所有冷缓存/抠图闪烁消除。Inspector 确认 iPhone 与 Android 加载本轮代码；iOS 交互、双端完整导出与冷启动持续性能仍待验证。

2026-10-13 RN 元素/浮层迁移新增 selection-gestures.test.mjs 四项生产 Hook 回归：节流/末次 patch 先于 finish，多指会话只提交一次，同类型更新/回调变化保留识别器并读取最新目标，等比例/文字缩放及禁用/点击配置。相关回归 115 项通过，TypeScript/旧领域引入检查通过，lint 0 错误/19 项既有警告。RN 绘制函数、memo 比较器和浮层 JSX 与迁移前去注释 AST 一致。ADB 无设备且缺少 Computer Use/node_repl，未执行本批真机/Simulator 交互；模拟 Hook 不证明原生生命周期或帧性能。双端需补两图切换、失焦重选、手柄/多指、翻转、保存重开与高清对照。

2026-10-13 SVG 绘制器拆分新增 canvas-svg.test.mjs 四项生产绘制回归：遮罩/层序、变体等待/镜像、文字对齐、描边/贴纸比例、未变化图层 memo 输入稳定与自身 URI 更新。相关测试 111 项通过，TypeScript/旧领域引入检查通过，lint 0 错误/19 项既有警告。另与迁移前实现对照 12 种输入，展开的 JS 形状树一致；未证明原生像素、生命周期或帧性能。ADB 无设备且缺少 Computer Use/node_repl，未执行本批真机/Simulator 交互；双端四组合、切换/翻转、保存重开和高清对照仍待补验。

2026-10-13 后续拆分新增 `node --test components/diy-canvas/canvas-layers.test.mjs` 六项生产组件回归：原图/出血/独立比例/磁环排序、字体预览测量、越界副本、A→失焦→B→A 常驻浮层、双端命中时机/坐标/手势回调、锁定与静态导出边界。相关测试 107 项通过，TypeScript、旧领域引入检查通过，lint 0 错误/19 项既有警告。模拟 Hook/JSX 不证明真实原生生命周期与帧性能。Inspector 确认 iPhone 与 Android `24115RA8EC` 加载新组件；指定 `2509FPN0BC` 前台为其他应用，本批未切换操作，无新增交互证据。Simulator 缺少 Computer Use/node_repl 未执行；下一步仍需在双端复测编辑、失焦重选、连续拖动/翻转、保存重开与高清像素对照。

2026-10-13 按优先级拆分新增 `node --test components/diy-canvas/canvas-regression.test.mjs` 七项回归，覆盖共用显示副本、文字预览、混合命中、最终线稿 URI 单次解析、旧异步结果/卸载取消、翻转就绪及隐藏导出原图边界。既有 workspace 测试改为执行新资源 Hook 的实际派生/effect 与领域查询；本批 101 项相关回归通过。双端视觉、手势及高清导出仍需人工对照，资源 Hook 的 mock 调度不证明真实 React/原生首帧时序。

本批 Android `2509FPN0BC` 已操作单个双层磁环现有样本的前景编辑、拖动、失焦重选与确认保存返回，截图归档至 [画布资源拆分证据](./evidence/2026-10-13-canvas-resources-android/README.md)。iOS/Android Inspector 均确认当前拆分代码已加载；当前无所需 Computer Use 工具，跳过 Simulator，已授权 Android 真机替代本批可达交互检查。未勾选四组合、冷启动首帧、连续两图切换/翻转、iOS 交互或高清像素对照。

2026-10-13 首次拖动治理新增 `node --test features/diy/image/canvas-parsing.test.mjs`，验证五种 PNG 滤波、Alpha 内容、同步/分片圆角结果一致及宏任务让出。已确认双端 Metro 加载新解析代码；运行阶段日志见 S7-G 留痕。真实首帧视觉反馈、冷启动四组合、翻转与导出仍待人工证据，不据此勾选 A1–A4。

2026-10-13 两图切换治理新增 `workspace/workspace-regression.test.mjs` 两项资源请求/effect 回归，DIY 测试合计 90 项通过。iPhone Inspector 确认已加载按需翻转代码；真机待验步骤：冷启动进入两图编辑页，快速拖动 A → 点选并拖动 B → 再点选并拖动 A，重复至少三轮；检查连续跟手、无积压后跳位及最终位置正确。随后分别水平/垂直/双向翻转、移动、立即保存并重开，检查显示和保存结果。当前缺少 Computer Use 触摸工具，未执行模拟器交互，也未取得本轮真机视觉通过证据。

### 2.1 当前可执行命令

代码批次按影响选择相关用例；完整回归执行下列命令（包含子目录测试）。纯文档改动检查链接、差异与必跑静态检查即可。

```bash
node --test --test-reporter=dot components/diy-canvas/*.test.mjs components/screens/craft/diy/image-crop/migration.test.mjs components/screens/craft/diy/workspace/*.test.mjs components/screens/craft/diy/workspace/components/*.test.mjs components/screens/craft/diy/workspace/export/*.test.mjs components/screens/craft/diy/workspace/save/*.test.mjs components/screens/craft/diy/workspace/navigation/*.test.mjs components/screens/craft/diy/workspace/submit/*.test.mjs features/diy/image/*.test.mjs features/diy/draft/storage.test.mjs features/diy/editor/editor.test.mjs features/diy/export/*.test.mjs features/diy/preview/*.test.mjs features/diy/document/*.test.mjs
node scripts/check-diy-legacy-imports.mjs
npm run lint
npx tsc --noEmit
git diff --check
```

当前领域用例：image/image-format.test.mjs 验证图片格式与动图拦截；draft/storage.test.mjs 覆盖生产存储/素材/抠图模块（替换文件、存储与 API 边界）；editor/editor.test.mjs 验证拆分后的编辑状态、操作与生命周期。它们不证明真实 React 调度、原生磁盘、触摸、抠图网络或性能。单草稿删除并发保护与孤立素材失败清理仍待补，不能声称相关断言已通过。

### 2.2 后续目标用例（尚待建立）

下表是目标清单，文件目前尚未建立，不能直接作为当前命令执行或标记通过。

保留最小单测（沿用 `node --test` 的 `.mjs` 方式）守护领域不变量。自动测试通过只说明代码契约未被明显破坏，不代表 UI、手势或跨平台功能已通过；人工验收稳定后可精简重复且维护成本高的用例，但不能删除图层上限、导出映射、草稿/预览契约等关键保护。

| 用例文件 | 覆盖 |
| --- | --- |
| `features/diy/document/commands.test.mjs` | 增删改、图层排序、翻转与 transform 原子合并、20 图层上限、角度归一化 |
| features/diy/editor/gesture.test.mjs | 手势事务提交/取消、临时变换与翻转原子合并，不依赖历史栈 |
| `features/diy/document/queries.test.mjs` | `hitTestElement` 重叠取最上层、旋转矩形、越界元素；排序与摘要 |
| features/diy/export/plan.test.mjs | 当前 snapshot.test.mjs 与 preview/plan.test.mjs 已验证单/双层映射、活动场景及画质上限；完整素材/变体就绪集合待 H4，设备尺寸/像素待验 |
| features/diy/preview/textures.test.mjs | 已由 preview/plan.test.mjs 执行实际计划/映射/session 清理；不另建重复测试，双端背景/前景/磁环显示仍待验 |
| `features/diy/draft/assets.test.mjs` | 预览变体最大边约 1280、宽高比与原图一致、生成失败回退 `uri` |
| `features/diy/image/crop-utils.test.mjs` | 比例约束、越界钳制、图像坐标映射 |

目标脚本：实施 P1 时新增 `npm run diy:test`（`node --test features/diy/**/*.test.mjs`）。当前仓库尚无该脚本，P1 完成前不得把它列为已执行验证。

## 3. 双端功能回归矩阵

以下全部勾选项仍待设备证据；标注 G/H 目标的项目在对应实现交付后验证。测试人员在全部重构完成后同时回归 S1–S6 已迁移的 UI 与操作，不需默认阅读历史全文。

### S1–S6 整体回归清单

- 四组合下检查入口/加载/失败态、总览与精调、顶部和底部工具栏、图层/图片/文字/描边/抠图弹层；布局、按钮状态、弹层顺序与旧版对照。
- 相册/相机普通图片直入画布；权限拒绝、取消、动图拦截、显式裁剪与抠图写回；返回编辑器无重复插入或丢层。
- 拖动/缩放/旋转/翻转后立即保存/预览，排序/锁定/隐藏、文字/字体恢复、描边与当前图片抠图成功/失败/取消；Android 首次点选、重叠最上层与首次拖动专项。
- 精调确认、离开确认、Android 返回、缺前景确认；重复点击、失败解锁、保存重开、后台恢复与选图返回；最新预览/印刷图一致。
- 游客门禁与短信 13100000001/111111 回跳；首页恢复、订单/工厂输入及两张印刷图上传规则，提交≠下单，不执行真实支付。
- 每项记录日期、平台/设备、样本组合、操作、预期/实际结果、截图/日志与问题编号。未验证不得打勾；S7-G/H 改过的路径需在最终验收重新覆盖。


| # | 场景 | iOS | Android | 断言 |
| --- | --- | --- | --- | --- |
| 1 | 单层：加图（原图直接入画布）→ 拖动/比例缩放/旋转/双向翻转 | ☐ | ☐ | 元素可见、松手后位置保持、选中框跟随、无闪烁 |
| 2 | 单层：复制 / 删除 / 置顶 / 置底 / 上移 / 下移 | ☐ | ☐ | 排序改变且不隐藏其它图层 |
| 3 | 单层：无透明度控件；锁定、隐藏 | ☐ | ☐ | 单层不应用透明度；状态持久化、锁定后不可拖动 |
| 4 | 单层：双击铺满 ⇄ 还原 | ☐ | ☐ | cover/contain 切换、印刷无留白 |
| 5 | 单层：文字输入、字体切换、颜色修改 | ☐ | ☐ | 文字渲染与导出一致 |
| 6 | 单层：描边颜色/粗细档位 | ☐ | ☐ | 描边随选中态预览、导出保留 |
| 7 | 单层：对选中图片抠图（成功/失败/取消） | ☐ | ☐ | 成功替换原图；失败可重试且不丢失元素 |
| 8 | 单层：动图选择被拦截 | ☐ | ☐ | 提示“暂不支持动图”，不写入草稿、不崩溃 |
| 9 | 单层：手势结束与临时变换后翻转 | ☐ | ☐ | 保存/预览不丢旋转或缩放 |
| 10 | 单层：保存 → 重开 | ☐ | ☐ | 元素、变换、图层顺序、资产全部恢复 |
| 11 | 单层：360° 预览 | ☐ | ☐ | 纹理为最新编辑结果；预览期间编辑被锁 |
| 12 | 单层：提交制作 | ☐ | ☐ | `printImg1` 存在；提交≠下单 |
| 13 | 双层：场景切换，步骤 2 不能编辑步骤 1 图层 | ☐ | ☐ | 非活动场景不可选中/变换 |
| 14 | 双层：背景与前景各自完成编辑 | ☐ | ☐ | 双场景数据独立且持久化 |
| 15 | 双层：透明度仅双层可见且作用于活动场景 | ☐ | ☐ | 单层不出现透明度控件 |
| 16 | 双层：360° 预览按当前场景取层 | ☐ | ☐ | 背景态只显示背景；前景态显示累计 |
| 17 | 双层：提交制作 | ☐ | ☐ | `printImg1` + `printImg2` 均存在 |
| 18 | 越界元素：拖出机身仍可选中、点空白取消选中 | ☐ | ☐ | 命中行为两端一致 |
| 19 | 元素达到 20 层后继续新增、复制或裁剪回写 | ☐ | ☐ | 第 20 层可写入；第 21 层统一提示上限且不写入 |
| 20 | 首页/订单/我的设计入口预览 | ☐ | ☐ | 不依赖编辑器 activeScene，展示完整合成 |

### 3.1 命中专项（P3 准入门槛）

| # | 场景 | iOS | Android | 断言 |
| --- | --- | --- | --- | --- |
| H1 | 冷启动后**首次**点选元素 | ☐ | ☐ | 一次点中，不需要点第二次 |
| H2 | 失焦后点回原元素 | ☐ | ☐ | 一次点中 |
| H3 | 新上传图片后立即点选 | ☐ | ☐ | 一次点中（验证 Fabric 首提交未落定是否吞命中） |
| H4 | 点空白取消选中 | ☐ | ☐ | 不出现“又选中又失焦”的焦点闪现 |
| H5 | 越界元素（拖出机身）可选中 | ☐ | ☐ | 命中与绘制一致 |
| H6 | `variant='fallback'` 复跑 H1~H5 | ☐ | ☐ | 与 `gesture` 表现一致 |

当前组件提供 `hitTestVariant='pressable' | 'geometry'`，默认 pressable。上述 H6 的 fallback 对照使用 `hitTestVariant='geometry'`；几何层仍保留选中浮层上方的原生命中防护。首次/新上传点选失败时需记录设备证据再对照另一条路径，尚未进行设备切换验收。

### 3.2 Android 首次拖动性能专项（P0/P3 阻断门槛）

| # | 场景 | 断言 |
| --- | --- | --- |
| A1 | 清缓存冷启动，进入已有默认选中图层的 DIY 页面后立即拖动 | 图层持续跟手，不得静止数秒后跳到终点；首个视觉反馈不超过 200ms |
| A2 | 杀进程后重进同一草稿并立即拖动 | 表现与 A1 一致，缓存命中不得重复执行线稿 PNG 解压和逐像素扫描 |
| A3 | 单层/双层、裸壳/磁环四组合各执行 3 次 | 无超过 200ms 的 JS 长任务；结果取中位数并保留原始日志 |
| A4 | 导入超过 10MB 的静态图片后立即拖动 | 不崩溃、不长时间冻结、不在松手后回退或跳位 |

诊断日志必须使用中文标题，并分别记录资源读取、PNG 解压、Alpha 解码、几何扫描、字体恢复和首帧交互；未经数据确认，不得把任一候选任务写成唯一根因。

### 3.3 预览专项

P1–P5 中的低清、场景取层和解耦策略是 H 目标；当前先验证既有预览无回归，H 交付后再按完整目标验收。

| # | 入口 | 动作 | 断言 |
| --- | --- | --- | --- |
| P1 | editor | 点击 360° 预览 | 只生成当前场景的低清临时纹理，不生成/覆盖高清 `printImg1/2`；先出现编辑器内加载态，跳转后为模型加载态；无旧纹理 |
| P2 | editor | 预览准备期间点编辑/保存/返回/切场景 | 全部被锁，不产生连续跳页 |
| P3 | editor | 双层：背景态/前景态各预览一次 | 按当前场景取层 |
| P4 | craft | 点击 360° 预览 | 不执行现场 `captureRef`；复用已保存高清 `printImg1/2` 并按画质上限准备纹理 |
| P5 | editor / craft | 记录「点击 → 图片 loading 完成 → 跳转 → 模型显示」 | 单/双层各 3 次取中位数，与基线对照 |
| P6 | my-design / hot-work | 走既有预览路径 | 仅回归无行为倒退；不纳入本期统一入口耗时指标 |

### 3.4 大图专项

原图/previewUri 持久双份已接入 native 大图导入与工作区显示；小图、Web、失败/缺失预览回退原图。以下为设备验收目标，尚未据自动用例勾选。

2026-10-13 已局部限制可见 SVG 的翻转 PNG 长边为 1536（小图不放大），不修改原图或草稿结构，尚未覆盖普通未翻转图片的预览变体，也未交付 B4 的 previewUri 字段契约。新增 `node --test features/diy/image/flipped-image-cache.test.mjs` 三项测试与 workspace 局部 SVG 刷新回归，DIY 共 94 项通过。双端追加人工步骤：两图编辑页分别快速连点水平、垂直及交替点击各 10 次，最终方向按点击奇偶与最后状态一致；检查另一图层/线稿不闪烁、随后拖动跟手；带透明抠图与描边重复操作，立即保存/重开并比对高清导出。Inspector 已确认双端加载代码；ADB 无设备且缺少 Computer Use 触摸工具，以上人工步骤仍待验。

| # | 场景 | 断言 |
| --- | --- | --- |
| B1 | 导入 >10 MB 单图，拖动/缩放/旋转 | 帧率不明显掉档，无卡死 |
| B2 | 同一元素水平/垂直翻转 | 无残影、无透明副本 |
| B3 | 导出印刷图 | 清晰度不下降（导出去原图，非预览变体） |
| B4 | 草稿 JSON | `assets[].uri` 为原图；native 大图成功生成时 `previewUri` 为草稿私有 PNG，宽高比一致；小图/Web/失败允许缺省并回退原图 |

## 4. 等价性断言（不止截图）

1. 导出图：与第 1 节基线比对**像素尺寸**；关键区域做视觉比对；差异必须能解释（例如已知修复项）。
2. 结构：导出 `DiyDocument` JSON，比对 `scenes[].elements[].transform`、`opacity`、顺序、`assetId` 引用完整性。
3. 不变量：单层必有 `printImg1`；双层必有 `printImg1`+`printImg2`；产品变更使旧导出失效。
4. 性能：记录 360° 预览点击到进入预览页耗时、导出耗时（分段：线稿尺寸、画布就绪、`captureRef`），与基线对比不得劣化。
5. 交互：编辑操作首个视觉反馈不超过 200ms；Android 首次拖动不得积压后跳位；峰值内存不高于旧版同设备基线。

### 4.1 新旧并行对照（P6 切换前必做）

P0 先从旧实现导出固定 JSON、素材、导出图和录像；旧/新实现分别在独立工作树、构建或受控测试入口导入同一批样本。不得依赖 切换 v3 后不可见的本机旧草稿。随后：

1. 导出 `composite` / `printImg1` / `printImg2`，比对像素尺寸与关键区域。
2. 导出草稿 JSON，比对 `scenes`、`transform`、`opacity`、图层顺序与 `assetId` 引用。
3. 记录两侧 360° 预览分段耗时与导出耗时。
4. 用户可见 UI、操作顺序、手势结果和导出结果不得因重构产生差异。允许差异只限已确认的产品规则或内部实现：图层上限由当前 24 调整为目标 20；预览纹理分辨率和命中技术方案属于内部实现，不得改变其他用户可见结果。

### 4.2 旧代码删除前置验证清单（P7 阻断门禁）

1. P0 的四种样本（无磁环单层、带磁环单层、无磁环双层、带磁环双层）均已归档 JSON、素材、导出图和双端主链路录像。
2. 第 2.1 节静态检查、实际回归测试与旧领域引入门禁全部通过；若届时新增 npm run diy:test，再验证该脚本与完整用例覆盖，当前不得将其列为已执行命令。
3. 第 3 节的 iOS/Android 编辑、命中、预览和大图矩阵全部完成；未验证项不得进入 P7。
4. 第 4.1 节的新旧对照有像素尺寸、关键区域截图、JSON 与预览分段耗时证据，所有差异均已结论化。
5. 订单、工厂图、设备建草稿、缓存清理、选机/效果/材质、首页草稿预览均已迁移到 `features/diy`，并完成其编译和对应回归；迁移只改 import，不改业务逻辑。
6. 删除前执行下列命令，`app`、`components`、`features`、`hooks`、`utils` 中不得存在生产代码命中：

   ```bash
   rg -n 'features/diy-editor|components/diy-editor|diy-editor-workspace' app components features hooks utils
   ```

7. 删除后再次运行第 2 项命令和双端核心 E2E；仅历史文档允许保留旧路径文字引用。

## 5. 已知取舍（必须写进发布说明）

- **旧草稿不迁移**：v3 独立存储，正式首页不读取旧草稿；旧 v2 数据保留用于回退，不自动清空。账号、订单、公共缓存不受影响。
- **不兼容旧版本**：不支持旧 App 版本、旧草稿或降级安装后的数据，也不保留旧目录转发层。
- 贴纸功能被删除，不再出现在任何入口。
- 独立抠图图库与撤销历史不迁入新模块；当前图片抠图与手势事务保留。

## 6. 通过标准

- 第 2 节命令与保留的关键单测通过，作为辅助证据。
- 第 3 节矩阵在两台真机/模拟器（至少 1 iOS + 1 Android）上逐条人工打勾，并完成旧版 UI 与操作对照；这是最终结论。
- 第 4 节全部等价性断言均有证据（截图/JSON/日志）。
- 无 P0/P1 缺陷；未验证项必须显式列在发布说明的“已知限制”中。

## 7. 本次文档整理留痕（2026-10-12）

Android 描边粗细后续：实际导出 PNG 中绿色矩形上/下沿约 17px、左沿约 20px。RN 普通边框外扩从半宽改为全宽，使内缘与 SVG 一致，并先按逻辑比例适配图片/alpha 轮廓，再整体映射导出横纵比例，避免 contain 新增留白。新增生产组件回归验证非等比导出、镜像与描边边界，相关回归 126 项通过，lint 0 错误/19 项既有警告，TypeScript 通过。用户确认此前 iOS 3D 色带修复生效；本次 Android 修复后 PNG、双端保存重开及 Simulator 全流程待验。

2026-10-13 iOS 描边专项：实际前景导出 PNG 的宽半透明色带经 RN 描边节点裁剪修复后消失；重新进入 360 生成的新 PNG 同尺寸、同区域 alpha 64/32/23 → 0/0/0，矩形和抠图描边保留。见 [像素对照](./evidence/2026-10-13-ios-outline/README.md)。125 项相关回归通过，lint 0 错误/19 项既有警告，TypeScript/diff 通过。本轮未取得 3D 页修复后屏幕截图，未执行 Android 描边导出及 Simulator 全流程；不能据 PNG 证明双端完整矩阵通过。

- S1–S6 交付记录按原章节号归档至 steps/s1-s6-ui-migration.md；S7 拆为 A–F、G、H、I 四份任务文档，原 ui-operation-steps.md 缩为导航与阅读规则。
- 修正当前领域/v3/20 层进度摘要与旧章节引用，明确目标用例和现有测试的区别；原任务缺口与双端待验状态不变。
- 本轮只有文档变化，不运行模拟器 E2E；未改运行代码或 UI，本文设备验收仍待后续代码交付与测试人员补齐。
- 本轮验证：83 个本地文档链接检查通过；S1–S6 第 4–11 节详细记录与 A–F 状态行保留检查通过；当前测试命令的文件路径检查通过。npm run lint 0 错误/19 项既有警告，npx tsc --noEmit 与 git diff --check 通过；原入口由 28127 字符缩至 1453 字符。未执行代码回归测试或设备验收。

## 2026-10-14 H2/H3 验证边界与设备补验

- 新增 20 项：export/export-lifecycle.test.mjs 7 项，覆盖两类导出共用画布、印刷/预览尺寸区别、native 超时尾任务/永久不返回、后台/卸载、准备超时与旧 ready；editor/editor.test.mjs 6 项覆盖写盘前签名、写盘中编辑/切场景补写、旧静默保存排队、卸载/请求取消与单飞共享结果隔离；navigation/navigation.test.mjs 3 项覆盖后台/版本变化清理及忙状态；save/checkpoint.test.mjs 1 项覆盖保存取消；preview/plan.test.mjs 3 项覆盖全部画质计划、兼容映射与 session 清理。
- 测试执行生产 Hook/回调与纯模块，只替换 React/计时器/文件/API/原生截图边界；不能证明原生文件写入原子性、RN 真实图片解码、触摸拦截或高清像素。旧预览“回退已保存图”断言已改为失败提示重试，迁移 AST 对照仅归一化本批明确变化的快照/ready/场景绑定和加载覆盖层，其余布局保留。
- 双端补验：四组合分别预览背景、前景、总览；核对单层磁环下设计和双层缺前景映射；模型失败时低清 composite 仍展示当前场景；预览前后 printImg/工厂字段不变，保存/提交仍按线稿尺寸，单层工厂图第二张仍为纯定位图。
- 交错补验：预览准备时点击编辑/保存/返回/切场景，检查加载覆盖层与 Android 返回；等待或截图中后台再恢复、快速离页返回、反复预览；截图/写盘失败后 loading 释放可重试；保存中编辑或切场景后不能回退旧位置/成图，重开保留最新可持久化状态。保存中杀进程只能恢复最后完成快照，不把该情况算作可回滚事务。
- 入口回归：游客进入订单的登录回跳及 13100000001/111111 短信路线；首页草稿预览不现场截图，继续使用持久图；订单/工厂与我的设计维持既有来源。当前无交互工具，本批全部设备项待补。
- H5 量测：沿用 DIY导出 分段日志与新增 DIY预览 临时纹理开始/完成日志，记录实际尺寸、截图时间、页面至 Runtime 时间和峰值内存；本批无测量数据，旧 8.8s/17.2s 只作历史基线。

### 2026-10-14：场景预览与首次加载回归

- 本批 `features/diy`、`components/diy-canvas` 和 `components/screens/craft/diy` 共 162 项自动回归通过；`npm run lint` 0 错误/19 项既有警告，`npx tsc --noEmit` 与 diff 检查通过。没有设备耗时或像素证据，不声明首帧即时显示或具体提速。
- 自动回归新增：总览/精调背景与前景四入口均传活动场景；截图需资源和 SVG 同时就绪，首次准备不显示新增遮罩或提示；后续素材准备不遮住旧画布但阻断截图；隐藏导出无加载文案，高清透明分支不等待低清副本；预热跳过隐藏/废弃素材，实际翻转后只预热实际变体。
- iOS / Android 待人工验收：冷缓存首次进入背景/前景总览与精调，确认无新增加载遮罩或文案，准备完成后设计一致；切场景、返回重开、新增/翻转图片无整屏重新隐藏。
- 四组合（单双层 × 裸壳/磁环）待验：背景 360 不出现前景；前景 360 双层叠加；模型失败的平面降级同场景；返回编辑、保存重开和印刷图内容/尺寸保持正确。
- 设备阻塞：环境没有技能要求的 Computer Use/node_repl，未执行双端交互、游客/短信路线及首帧像素验收；静态与 Hook 测试不替代这些验收。
- 影响报告脚本 scripts/impact-report.sh 在当前仓库不存在，已按调用链手动确认影响域为 DIY 可见画布、编辑器导航与预览会话映射；未触及 API/持久化/工厂合成/原生/Viewer bundle。

### 2026-10-14：H4 变体会话验证

- 第 2 节完整命令扩展为 image/*.test.mjs，169 项通过；新增 6 项缓存生命周期与 1 项宿主接线测试。覆盖多宿主共享/最后卸载清理、effect 重放、真实退出重入、原生晚到/排队取消/新会话保护、普通与翻转共用队列、预解码失败及删除异常、web 不删本地文件；既有尺寸/翻转/串行/重试断言继续执行生产模块。
- npm run lint：0 错误/19 项既有警告；npx tsc --noEmit、git diff --check 通过；node scripts/check-diy-legacy-imports.mjs：452 个源文件/0 条。
- 双端补验：四组合进入总览/精调，翻转、切场景、打开相册和后台恢复；退出所有画布后确认生成 PNG 释放，重入正常生成；保存重开及高清导出尺寸/清晰度不变。记录退出前后临时文件和峰值内存。缺 Computer Use/node_repl，全部设备项待验，不据 JS mock 宣称 GPU/原生图片缓存已释放。
- B4 的持久 previewUri 契约尚未交付；原图字节生命周期、会话内废弃变体逐项释放及强杀后清理仍后置。

### 2026-10-14：H4 持久素材预览验证

- 完整自动命令 175 项通过（本批新增 6 项）；TypeScript 通过，lint 0 错误/19 项既有警告；旧领域引入门禁 454 个源文件/0 条；diff 检查通过。
- 新用例运行生产素材/存储模块与工作区实际 map 表达式：大图持久化/重开/独立复制/删除，沙盒路径恢复/预览缺失回退，小图/Web 不生成，生成/复制失败回退，复制失败不借用源路径，待确认抠图临时与结果预览清理，显示使用预览而抠图/隐藏截图使用原图。mock 文件系统与 image-manipulator 不证明真实 PNG Alpha 或原生图片缓存行为。
- 双端待验：>10MB 图片导入、翻转、描边、切场景；保存重开确认 JSON assets[].uri 保持原图且大图 previewUri 在草稿目录；复制设计后删除源设计，副本仍正常；移除预览文件重开，画布回退；对照高清印刷像素尺寸/清晰度/透明边缘；游客与短信回跳。缺 Computer Use/node_repl，本批未操作模拟器。
- 存储失败孤儿文件、导入取消与原图字节锁、强杀后临时文件、会话内废弃临时变体逐项回收仍待治理；H4 未标记整体验收通过。

### 2026-10-14：C 单草稿删除与索引并发

- 统一命令 181 项通过（新增 6 项）；TypeScript 通过，lint 0 错误/19 项既有警告；引入门禁 454 个源文件/0 条。
- 运行生产 storage/files 模块，用受控 Promise 卡在 native 索引写入、Web JSON 写入和 removeItem：验证删除等待、排队/晚到拒绝、重复删除共享、失败重试、其他草稿保存保留及并发创建/删除不丢索引。自动化不证明原生强杀事务或真实触摸。
- Android 2509FPN0BC/7f4e5881，当前仓库 Metro 已存在，使用现有 Dev Client；可达观察包括新建 iPhone 17 Pro Max 草稿、精调确认返回与首页恢复。设备系统 SwitchAccessService 拦截输入，经用户授权临时关闭后完成删除专项，测试后已恢复并核对。截图工具 SCREENSHOT_FAILED，采用主屏 ADB 文件截图与每步新 UI 树排查，未执行 Simulator。
- 专项通过：新测试草稿删除、切回剩余草稿、目录由 3 个变为原有 2 个、Refresh 后未复活、另一草稿可切换。见[设备证据](./evidence/2026-10-14-android-draft-delete/README.md)。待补：设备精确并发、后台恢复/强杀、最后测试草稿删除回空状态、单/双层和磁环组合、iOS 及游客/短信路线。不得删除用户原有样本作为测试。

### 2026-10-14：D/H4 素材失败与取消清理

- 2026-10-14 S7-D/H4 素材失败清理：assets.ts 清理部分复制失败目标，按草稿 JSON 的素材 ID/URI 保护已提交文件；JSON 写入失败回收本次新原图/预览，索引失败或引用读取失败保留文件。导入/抠图确认只在 JSON 实际包含新素材时返回成功，删除/清空后的晚到导入返回 null 并回收新文件。cutout.ts 在待确认流程结束时回收上传源和未提交结果；cutout-service.ts 在上传结束后释放本次全部压缩临时图。取消待确认素材先保存引用再清文件；JSON 失败保留原引用/文件供重试，仅索引失败且 JSON 已移除引用仍清理文件。192 项自动回归、TypeScript 通过，lint 0 错误/19 项既有警告；454 个源文件无旧领域外部引入。v3 schema/键、UI、订单/工厂/3D/原生配置不变。ADB 当前无连接设备，本批未改辅助设置、未完成新增真机验证；Simulator 缺 Computer Use/node_repl，未执行。裁剪页临时输出、强杀后遗留文件、会话内移除素材即时释放、并发编辑快照覆盖及双端全验收仍待治理。
- 自动故障注入和受控 content 字节读取检查参见 draft/storage.test.mjs；当前完整命令为第 2.1 节。待设备补验相册取消无新增、普通图导入/重开、当前图片抠图取消/确认、保存失败重试及双端四组合；不把 mock 验证记为真机通过。

### 2026-10-15：裁剪临时文件生命周期

- 2026-10-15 H1/H4 裁剪临时源清理：普通裁剪与抠图裁剪生成的 native file:// 临时结果在成功复制到草稿私有目录后由 assets.ts 释放；picker/camera 原图不清理，Web 不执行本地删除。新增生产回归覆盖临时 generated 源释放与 picker 源保护；完整 DIY 回归 193 项通过，TypeScript 通过，lint 0 错误/19 项既有警告。设备当前未操作，真机/Simulator 验收仍待补；强杀后的系统临时目录扫描、原图字节锁与会话内废弃变体即时释放仍未完成。
- 自动回归新增普通裁剪临时源释放与 picker 原图保护；不等同于 Android/iOS 文件系统或强杀场景验收。

### 2026-10-15：裁剪临时源生命周期

- 2026-10-15 H1/H4 裁剪临时源清理已接入：普通裁剪与抠图裁剪的 generated file:// 结果在复制到草稿私有目录后释放；picker/camera 原图保留，Web 不执行本地删除。新增生产回归覆盖临时源释放与 picker 原图保护；完整 DIY 回归 193 项通过，TypeScript 通过，lint 0 错误/19 项既有警告。强杀后的系统临时目录扫描、原图字节锁、会话内废弃变体即时释放和设备验收仍待完成。
- 自动回归不替代真实文件系统、强杀、双端交互和高分辨率导出验收。

### 2026-10-15：H1 原图读取租约

- 2026-10-15 H1 原图字节读取租约：新增 features/diy/export/asset-lease.ts；印刷导出与预览导出在快照期间按 asset URI 持有租约，素材删除/文件清理等待租约释放后再执行，避免截图读取期间删除原图。租约释放函数幂等，后台/卸载/失败路径由导出 finally 释放。关键边界补中文注释，新增删除等待导出租约的生产回归；完整 DIY 回归 194 项通过，TypeScript 通过，lint 0 错误/19 项既有警告。未改存储键、导出格式、订单/工厂算法；设备验收仍待补。
- 自动回归覆盖导出持有租约时删除等待；不替代原生文件系统、强杀和设备像素验收。

### 2026-10-15：H1 原图读取租约

- 2026-10-15 H1 原图读取租约：新增 features/diy/export/asset-lease.ts；印刷导出与预览导出在快照期间按 asset URI 持有租约，素材删除/文件清理等待租约释放后再执行，避免截图读取期间删除原图。租约释放函数幂等，后台/卸载/失败路径由导出 finally 释放。关键边界补中文注释，新增删除等待导出租约的生产回归；完整 DIY 回归 194 项通过，TypeScript 通过，lint 0 错误/19 项既有警告。未改存储键、导出格式、订单/工厂算法；设备验收仍待补。
- 自动回归覆盖导出持有租约时删除等待；不替代原生文件系统、强杀和设备像素验收。
