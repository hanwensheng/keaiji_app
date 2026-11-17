# 下单保存选中颜色模型

## 数据链路

- 下单接口继续使用现有 `showModel` 字段提交已在远端的 GLB URL，不重复上传模型文件，不新增接口字段或修改草稿格式。
- 订单仓储按草稿 `activeColorVariantId` 匹配颜色项，优先使用该项的 `modelGlbUri`；没有有效地址时依次使用草稿当前模型、订单输入的 `showModelUri`、订单输入的 `caseModelGlbUri`。只接受 HTTP(S) 地址，空字符串不会遮挡后续有效地址。
- 本地订单快照的模型字段统一保存实际提交的 `showModel`，避免选中颜色模型与旧机型汇总字段不一致。历史订单购买使用订单自身快照。所有候选模型均缺失时省略 `showModel`，不因缺少模型阻断下单。
- “我的设计”详情已优先读取服务端 `showModel`，使用 `printImg1` / `printImg2` 还原设计；此行为无需改动。后端仍需保存下单模型并将其返回到设计详情。
- 旧设计 `showModel` 为空时沿用按品牌、机型 ID 查找机型顶层模型的现有逻辑；没有可用模型时展示 `showImg` 平面图，不自动回填历史设计记录。

## 验证

- `node --test features/order/show-model.test.mjs features/order/order-entry.test.mjs features/order/print-image-upload.test.mjs`：19 项通过，覆盖颜色选择、模型兜底、创建订单请求与快照、无模型下单，以及设计详情的单/双层贴图和平面图降级。订单和支付依赖均为测试替身，未创建真实订单或支付。
- `npm run lint` 通过（21 条现有警告）；`npx tsc --noEmit` 通过。
- 当前环境缺少项目规定的 Computer Use 工具，未执行 iOS/Android 游客、短信登录、颜色切换下单和设计详情的模拟器交互回归；后端保存及设计接口返回 `showModel` 的完整链路仍需新订单联调验证。
