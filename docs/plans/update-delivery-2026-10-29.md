# 2026-10-29 更新与提交核对

## 更新范围

- DIY/Home：[工作区、刻度、空白点击及预览入口](../diy-rebuild/editor-tabs-and-transform.md#2026-10-29-工作区刻度与预览入口)。
- 热门作品：[分类保持和分页](./hot-works-model-and-refresh.md#2026-10-29-分类保持与分页)。
- 订单：[售后提示及移除复购入口](./order-confirm-api-and-pricing.md#2026-10-29-售后提示与复购入口)。

## 目录请求与效果媒体

`features/catalog/repository.ts` 对品牌、效果、材质列表分别保留模块级 Promise，复用并发请求及成功结果，失败清除对应 Promise，后续调用可重试。成功结果在当前 JS 进程内持续复用，没有 TTL 或主动刷新；详情接口保持原行为，支付核价仍使用独立效果/材质详情请求。首页焦点回调去除重复触发，减少同一组目录请求。

`features/catalog/effect-media.ts` 在 `modelLinks` 非空时只取首个模型用于效果详情；没有模型数组时仍使用原有单模型或图片回退，不改 WebView Runtime 或 GLB。

## 名称与协议文案

`app.json` 的应用显示名由“壳爱记”改为“刻爱记”；版本号仍为 1.0.44。隐私提示、服务协议页面、隐私协议与账号注销协议，以及中文语言资源和提取清单同步对应名称。此批为这些文件内的名称替换，不代表仓库所有历史名称或原生工程名称已整体迁移。

应用安装名称属于原生构建配置，新名称需下次重建并安装开发客户端或正式包后验证；仅 Metro 热更新不能证明安装名称已生效。没有调整 bundleId/package、版本号、原生模块或 viewer bundle。

## 验证

检查命令：`npm run lint`、`npx tsc --noEmit`、`git diff HEAD --check`。相关自动化回归命令：

```bash
node --test components/diy-editor/diy-editor-ruler.test.mjs components/diy-canvas/*.test.mjs components/screens/craft/select-craft-restore.test.mjs components/screens/craft/diy/workspace/navigation/navigation.test.mjs components/screens/craft/diy/workspace/components/preview-visibility.test.mjs components/screens/order/order-confirm-payment.test.mjs components/screens/order/order-countdown.test.mjs components/screens/order/order-success-navigation.test.mjs components/screens/tabs/hot-screen.test.mjs features/hot-works/data.test.mjs features/order/pricing.test.mjs
```

首次运行发现四项既有测试适配失败：新增空白点击层使三个用例误计元素节点；首页焦点回调通过 ref 调用后，测试提取器未识别该回调。按当前生产结构更新测试，保留元素命中、失焦晚到保护的断言，并增加空白点击验证。清理订单确认页一处行尾空白。

最终结果：127 项相关测试全部通过；TypeScript 通过；lint 为 0 错误、19 个既有警告；差异空白检查通过。目录列表 Promise 复用和效果首模型截取仅完成代码核对，未补充独立运行时验证。仓库缺少技能指定的 `scripts/impact-report.sh`，本次按改动调用链人工核对影响域。

当前工具列表没有模拟器技能要求的 `mcp__node_repl__js` / `computer-use:computer-use`，本轮无法完成双平台交互和截图验证。未验收游客/短信登录、编辑手感与旋转吸附、热门分页视觉、无模型入口、订单布局以及新安装名称；下一步需在具备工具的环境完成交互验证，并通过重建安装验证应用名称。未发起真实支付，未构建或发布安装包。
