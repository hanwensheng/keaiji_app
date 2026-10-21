# 旧 DIY 领域退出与编辑 Hook 拆分

更新日期：2026-10-12。适用目录：features/diy-editor 与 features/diy。代码事实优先于任务目标。

## 1. 当前结论

旧目录共 18 个文件。除废弃 sticker-repository.ts 外，其他文件已有新领域落点；其中存储和编辑 Hook 已按实际职责拆实现，成熟图片/字体工具主要保留算法归位，不能将归位表述为算法重写。当前应用代码和开发脚本没有外部引入 features/diy-editor；旧目录内部相对依赖及历史文档中的旧路径仍存在。

本轮修改 features/diy/editor/use-diy-editor.ts 及子模块，旧 features/diy-editor/use-diy-editor.ts 保留作为代码对照。保留旧源文件不意味着只切回旧页面就能回退：旧页面与共享画布也已接入新领域，回退必须同步恢复相关 import 和 v2 数据入口。

本轮不删除旧目录，也不修改 UI、原生包、存储键、订单/支付语义或 3D Runtime。技术依赖检查通过只是删除的一个条件，仍须双端验收。

## 2. 旧文件逐项去向

表中路径分别相对 features/diy-editor/ 与 features/diy/。

| 旧文件 | 当前实现位置 | 实际处理与剩余项 |
| --- | --- | --- |
| repository.ts | draft/storage.ts、files.ts、rendered-images.ts、session.ts、product.ts、assets.ts、cutout-service.ts、cutout.ts | 存储、素材、服务、会话实际拆分；v3 不读取/删除 v2；单草稿删除并发保护与失败遗留素材清理仍待补 |
| use-diy-editor.ts | editor/use-diy-editor.ts 与下表职责模块 | 实际闭包、状态和 effect 已拆；入口仅组合，公共返回接口保持 |
| types.ts | document/types.ts、mapping.ts | 2026-10-15：DiyDraft 为 DiyDocument 别名，输出位于 exports；DiyStoredDraft 仅用于平铺 JSON 映射，消费者已迁移；兼容 sticker 类型留 I 清理 |
| constants.ts | document/constants.ts | 配置归位，v3 独立键/目录，双场景合计 20 层 |
| utils.ts | document/queries.ts；部分编辑辅助函数在 editor/state.ts | 草稿、图层、几何、摘要工具归位；不是全面算法重写 |
| catalog-identity.ts | draft/catalog-identity.ts | 目录身份补齐流程，直接依赖 session 产品更新 |
| preview-session.ts | preview/session.ts | 内存预览会话实现归位；H 的纹理/印刷解耦尚未实施 |
| font-repository.ts | font/repository.ts | 字体目录、下载、缓存与恢复实现归位 |
| font-variation.ts | font/variation.ts | 字重解析与映射保留算法归位 |
| crop-utils.ts | image/crop-utils.ts | 裁剪几何与坐标转换保留算法归位 |
| image-format.ts | image/image-format.ts | 动图文件头判断保留算法归位 |
| image-format.test.mjs | image/image-format.test.mjs | 新位置可独立运行，不再使用旧位置测试命令 |
| flipped-image-cache.ts | image/flipped-image-cache.ts | 翻转文件缓存保留算法；异步请求稳定性优化另行处理 |
| cutout-outline.ts | image/cutout-outline.ts | 透明图描边几何保留算法归位 |
| line-art-inner-clip.ts | image/line-art-inner-clip.ts | 线稿可印刷区域缓存与协调实现归位 |
| line-art-inner-clip-detection.ts | image/line-art-inner-clip-detection.ts | 线稿区域检测保留算法归位 |
| png-alpha-decoder.ts | image/png-alpha-decoder.ts | PNG Alpha 解码保留算法归位 |
| sticker-repository.ts | 无新仓储 | 废弃且无外部调用；不迁入新目录，随旧领域目录删除；新类型/Hook 的兼容贴纸残留另行清理 |

## 3. 编辑 Hook 的维护落点

每个子 Hook 执行完整生产逻辑，共用唯一 draftRef 和选中/变换 ref，通过 Pick 类型声明实际输入。类型依赖只从基础状态到操作单向扩展，子模块不以总 Hook 的 ReturnType 定义输入，不制造类型环。为了保持行为，保留原 callback/effect 函数体，只显式补充跨 Hook 注入的稳定 setter/ref 依赖。

| 文件（相对 features/diy/editor/） | 实际职责 | 维护时必须守住的规则 |
| --- | --- | --- |
| use-diy-editor.ts | 组合状态、生命周期与操作，返回原 API | 创建一份状态，不复制草稿，不执行具体编辑事务 |
| use-editor-state.ts | React 状态、同步 ref、选中/工具/场景切换、视图派生 | 同帧读取依赖 ref；加载/主动保存基线与自动保存分开 |
| use-editor-loading.ts | 初始化、裁剪返回刷新、兼容远端素材合并 | 初始化 cleanup 后不写回；合并素材不能覆盖当前图层修改 |
| use-editor-mutations.ts | applyDraftMutation、场景修改、透明度、20 层校验 | 修改在克隆上执行；到顶/到底空操作不废弃成图或记历史 |
| commands.ts | 纯克隆/摘要更新/成图失效 | 不直接调用 React setter、文件系统或保存 |
| save-lifecycle.ts | 自动保存、手动保存、提交导出与绑定会话的保存检查点 | 450ms 防抖不驱动手动 loading；手动保存共享 Promise；提交不下单 |
| use-editor-transform.ts | 目标身份事务、临时变换、统一命令提交、翻转 | 中途不把手势指向另一层；翻转合并临时变换再一次写回 |
| use-editor-layers.ts | 删除、复制、铺满、排序、隐藏与锁定 | 删除指定层仍校验当前选中 ID；复制受双场景预算约束 |
| use-editor-text.ts | 文字内容、字体/颜色/宽度、图片描边 | 临时预览由页面持有，确认才写；描边关闭时清颜色来源 |
| use-editor-images.ts | 相机/相册、动图拦截、素材插入、兼容裁剪导航 | 拒绝/取消不写入；导入前刷新持久化草稿，沿用有限照片授权 |
| use-editor-cutout.ts | 当前图片抠图请求/确认，独立图库已删除 | 请求不改图层；确认才保存替换；同步锁 finally 释放 |
| use-editor-product.ts | 产品/颜色选择与清空设计 | 先应用当前意图再共用保存检查点，不回填旧快照；失效规则仍归产品领域 |
| use-editor-history.ts | 已于 2026-10-21 删除 | 不保留撤销/重做 API；目标身份手势事务独立保留 |
| state.ts、types.ts | 纯查询/签名/失效辅助与编辑入参/事务类型 | 不新增持久化字段，不再放未接入的保存生命周期 helper |

## 4. 引用检查与删除准备

新增 scripts/check-diy-legacy-imports.mjs，用 TypeScript AST 扫描静态 import/export、动态 import、require 和 import 类型，覆盖别名与相对路径；排除旧目录内部引用、历史文档、依赖和原生生成目录。发现旧领域外部引入即非零退出。动态拼接路径不能靠此扫描证明，删除前仍需文本搜索和构建验证。

~~~bash
node scripts/check-diy-legacy-imports.mjs
rg -n 'features/diy-editor' app components features hooks scripts --glob '!features/diy-editor/**'
npm run lint
npx tsc --noEmit
git diff --check
~~~

本轮将接口连通性脚本的旧仓储说明改为当前 API/抠图服务位置；该脚本只修改路径说明，未执行真实接口调用。旧目录里的测试注释和历史 JSON/Markdown 不属于运行时 import，不应改写历史记录来制造“全仓零匹配”。

删除顺序及前置条件：

1. 高：iOS/Android 单双层 × 裸壳/磁环对照通过，包含首次点击、手势/翻转、文字/描边/抠图、保存重开、最新预览/印刷、后台恢复及游客/短信登录回跳。
2. 高：确认订单/工厂/缓存/设备/首页消费者仍使用 v3 新领域，印刷上传两张和提交≠下单保持；运行引用门禁、静态检查与完整回归。
3. 中：独立删除 features/diy-editor，包含内部测试和废弃 sticker-repository.ts；保留新模块，旧 v2 数据按 2026-10-21 用户约束无需兼容、允许清理。重新执行检查与构建。本轮仅准备，尚未删除。
4. 中：新领域遗留的历史栈、贴纸类型/渲染分支及兼容抠图库按单独任务核对全部消费者再删除。旧目录删除不等于这些能力已清理，也不等于 G/H 的画布/导出目标已完成。

## 5. 验证边界与已有风险

新 editor/editor.test.mjs 执行实际组合 Hook 和全部子模块，手动推进渲染/effect，以稳定 setter/ref、受控存储/API/计时器模拟行为；不等同于 React 调度器或原生生命周期。覆盖旧初始化任务隔离、同帧读取、手势与翻转合并、20 层预算、空排序、场景切换、手动保存单飞、自动保存清理、相册取消/权限/动图、裁剪回填和兼容撤销重做。

本轮不改变既有并发策略：已开始的自动/手动保存不能取消，异步保存成功回填与后续编辑仍可能交错；正式入口已改为只挂载工作区，工作区唯一调用组合 Hook。兼容图库同步及历史栈仍在，不能标记原 S7-E 全目标完成。这些风险与 S7 嵌套文档/完整命令接入遗留继续在[S7 A–F 任务](./steps/s7-domain-refactor.md)追踪。

当前没有技能指定的 Computer Use/node_repl 工具，未运行双端交互或真机验收，不能以自动测试替代以上设备门禁。

本轮实际结果：完整回归 89 项通过（已有 81 项 + 编辑 Hook 8 项），TypeScript 通过，Lint 0 错误/19 项既有警告，diff 空白检查通过。拆分前后 81 个声明初始化器、5 个 effect 函数体及公开返回字段对照一致。引用门禁扫描 417 个源文件，0 条外部旧领域引入；用临时探针确认静态 import/export、动态 import、require 和 import 类型均能被拦截，探针已清理。

~~~bash
node --test --test-reporter=dot components/screens/craft/diy/image-crop/migration.test.mjs components/screens/craft/diy/workspace/*.test.mjs components/screens/craft/diy/workspace/components/*.test.mjs components/screens/craft/diy/workspace/export/*.test.mjs components/screens/craft/diy/workspace/save/*.test.mjs components/screens/craft/diy/workspace/navigation/*.test.mjs components/screens/craft/diy/workspace/submit/*.test.mjs features/diy/image/image-format.test.mjs features/diy/draft/storage.test.mjs features/diy/editor/editor.test.mjs
~~~


2026-10-21 状态补充：以上第 5 节测试数量和风险描述属于原拆分批次历史留痕。当前新领域已删除历史栈/独立抠图库，贴纸新增入口已移除；手势身份事务和裁剪取消/失败临时图收口详见 [S7-D/E](./steps/s7-domain-refactor.md)。旧 features/diy-editor 及仍在用的画布/组件未整体删除，I3 仍需双端设备与契约验收后独立收口。
