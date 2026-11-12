> 后续规则变更：从首页草稿发起购买时每次创建新订单；已有待支付订单仅从订单入口继续支付。本文关于按草稿复用待支付订单的描述为历史方案，详见 [草稿与订单流程](draft-order-boundary.md)。订单确认页进入及支付前静默同步最新报价，价格变动不再弹窗确认；下文相关弹窗和重复确认描述为历史方案。

# 订单确认页接口、逻辑与价格核对

适用代码：components/screens/order/order-confirm-screen.tsx、features/order/repository.ts、features/order/pricing.ts。本文区分修改前发现与修改后行为；接口路径以当前 api/modules 为准。

## 入口与数据归属

| 入口 | 商品来源 | 本地下单关联 | 印刷资源 |
| --- | --- | --- | --- |
| /order-confirm?draftId=… | features/diy/draft 读取当前账号本地草稿 | sourceDraftId 关联草稿 | 当前版本设计成图；支付时上传 |
| /order-confirm?orderId=… | useOrders 单条详情模式，读取历史订单商品快照 | 复购不绑定活草稿 | 复用历史订单远端印刷图，不依赖草稿后续编辑 |

同时存在两个参数时商品采用 draftId。页面数量固定 1，不支持购物车、优惠券与运费计算：优惠为 0、免配送费。地址来自 useAccountProfile({ addressesOnly: true })；优先选本流程选中的地址，再选默认地址，最后选首条。选地址仅更新内存选择，不修改地址簿默认项。

价格核对规则属于 features/order/pricing.ts；页面只组织加载、展示、确认和跳转。价格刷新只改变本页商品快照，不重写草稿、历史订单或成图。订单记录仍使用账号隔离缓存 order.records.v1:<scope>；草稿正文及 uploadedImages 仍由现有 DIY 持久化管理。本次无新增存储键、原生改动、查看器源码或生成资源改动。

## 全部相关网络请求

以下覆盖本页及其下单调用链。地址 CRUD、登录接口归各自页面，不在本页自动调用。

| 接口 | 触发条件 | 参数/响应用途 | 失败行为 |
| --- | --- | --- | --- |
| POST /v1/appUserAddress/findAllBySearch | 地址 Hook 首次加载 | pageNum=1、pageSize=200、userId；取得地址列表 | 仓储可保留本地地址；无地址时禁付 |
| GET /v1/ordOrder/findById/{pkId} | orderId 复购、支付后刷新/确认 | 历史商品、地址、金额、状态 | 详情 Hook 可回退同订单缓存；支付结果不明时保留待支付入口 |
| POST /v1/ordOrder/findPageBySearch | 订单号不能直接查主键等兜底查询 | orderNo、分页；按订单号找目标 | 查询失败向调用层报告；草稿入口不主动拉订单列表 |
| GET /v1/setGeneralSetting/find | 订单详情/待支付期限配置，内存未缓存时 | closeWaitTime；缺省按现有 15 分钟规则 | 配置失败不阻断订单内容 |
| GET /v1/bizPrintEffect/findById/{effectId} | 两种入口进入/重新聚焦、每次点击支付 | effectPrice（兼容 price）映射为效果价格 | 必须取得有效最新价格，否则不能下单 |
| GET /v1/bizPhoneCase/findById/{materialId} | 与效果查询并行 | casePrice、ringPrice | 必须取得基础价；带磁环还必须取得磁环价 |
| POST /v1/bizBrand/findAllBySearch | 旧草稿缺品牌/机型身份时，下单收口补齐 | 品牌列表匹配已有身份 | 未能补齐必需字段，save 前阻止 |
| POST /v1/bizModel/findAllBySearch | 上述补齐找到品牌后 | brandId、pageNum=1、pageSize=300；匹配机型 | 同上 |
| POST /secureImageUploadUrl | 点击支付且有尚未上传/不可复用的本地图片 | objectName[]、contentType[]，得到 uploadUrl/showUrl | 中止本次下单，已成功上传项保留供重试 |
| PUT 签名 uploadUrl | 每张需上传的图片 | PNG 字节、Content-Type；直传对象存储 | 不创建订单；等待其他在途上传收尾后释放锁 |
| POST /v1/ordOrder/save | 未找到可复用待支付单，商品和图片校验通过 | 见下方字段表；响应必须包含订单主键 | 不调用 pay，提示失败 |
| POST /v1/ordOrder/pay/{id} | 创建成功或复用待支付订单 | 返回微信支付参数 | 错误提示；微信取消/结果不明使用待支付错误和订单号回详情 |

接口均沿用现有 axios 门面、认证刷新与业务码处理；对象存储 PUT 使用签名 URL。客户端不调用 payNotify，微信回调由服务端负责；本页不查询优惠券、物流或订单状态计数。页面预览为 OrderProductPreview 的 RN Image，不启动 3D WebView，远端图片可能另有图片资源 GET。

挂载及聚焦可能同时触发 Hook 加载，详情仓储、地址仓储和系统配置各沿用现有在途合并/缓存策略。因此以上是逻辑调用清单，不保证每次打开页面都恰好发同样数量的 HTTP 请求。已移除确认页自身额外补拉详情的分支，由 useOrders 单条模式负责。

## 金额计算公式与字段

金额单位为元，实际先转换为分（round(value × 100)）再相加和比较，最后除以 100 显示两位小数。

| 来源接口/数据 | 原始字段 | 领域字段 | 计算含义 |
| --- | --- | --- | --- |
| GET /v1/bizPrintEffect/findById/{effectId} | data.effectPrice，兼容 data.price | CatalogEffect.price → OrderProductSnapshot.effectPrice | 效果单价 E |
| GET /v1/bizPhoneCase/findById/{materialId} | data.casePrice，兼容 data.price | materialBasePrice | 手机壳材质基础价 C |
| 同一材质接口 | data.ringPrice | materialRingPrice | 磁环附加价 R |
| 草稿 product.materialVariantKey | mag-safe / 普通规格 | isRing=1 / isRing=0 | 是否计入磁环加价 I；不是接口价格决定规格 |
| 历史订单（复购） | isRing | isRing | 沿用订单的磁环选择，不推断 |
| 确认页 | quantity=1 | quantity | 商品数量 Q |

公式：

- 材质单价 materialPrice = C + I × R。
- 商品单价 unitSalePrice = E + materialPrice = E + C + I × R。
- 商品金额 goodsAmount = unitSalePrice × Q。
- 运费 shippingFee = 0；优惠 couponDiscount = 0。
- 应付 payableAmount = goodsAmount + shippingFee − couponDiscount。
- unitOriginalPrice 当前等于 unitSalePrice（没有独立原价字段）。

例：effectPrice=30、casePrice=50、ringPrice=10，普通款单价 30+50=80 元；带磁环款单价 30+50+10=90 元。只修改 ringPrice 时，普通款金额不变；双层/单层模式不额外乘 2，工艺成本由效果价体现。

两个详情接口每轮均并行调用，各自使用该轮响应，不复用首次报价。报价请求传递 _quote 唯一参数及 Cache-Control: no-cache, no-store / Pragma: no-cache，避免相同 GET URL 的客户端/代理缓存；通用目录浏览查询保持原行为。服务端若自行缓存返回旧数据，客户端无法凭请求成功断言后台已生效，需核对实际响应中的上述字段与商品 ID。

弹窗展示上次确认价与该轮新单价，并列出该轮效果价、材质基础价、实际计入的磁环加价。上次确认价可能早于上次查询价：用户取消不会接受新报价，这是有意保留的确认语义。

原生弹窗内容为打开时的快照，不实时轮询后台。用户确认后立即重查两个接口；若期间再次调价，用刚确认的价格与最新响应重新弹窗，直到报价一致才继续下单。进入页面时的调价确认和点击支付时的调价确认均执行此规则。不能把第一次弹窗价格当作后续所有请求的最新价格。

## 下单字段映射

| 本页/领域值 | save 字段 |
| --- | --- |
| effectPrice | printEffectPrice |
| materialPrice（含已选磁环） | phoneCasePrice |
| 单价 × quantity | designPrice、orderPrice、payPrice（当前无优惠） |
| 品牌、机型、效果、材质身份 | brandId/name、modelId/name、printEffectId/name、phoneCaseId/name |
| 选择的磁环规格 | isRing |
| 收货信息 | address=region+addressLine、recipient、recipientPhone |
| 合成展示图 | printImg、showImg |
| 设计图 | printImg1、printImg2 |
| 商品 GLB 地址 | showModel |
| 平台、订单号 | orderSource、orderNo |

单价、划线价、商品金额、合计和支付按钮均由同一 latestProduct 计算，提交时优先使用核对后的分项金额，不回读草稿旧价覆盖。当前没有独立原价接口，因此划线价与售价相同，沿用现有显示逻辑。

## 修改后的完整流程

1. 聚焦检查 token；未登录跳登录，并保留 draftId 或 orderId 的 returnTo。
2. 读取本地草稿或订单商品快照。首次来源切换清理旧商品；同来源重新聚焦保留图片，支付中跳过商品重载。
3. 并行查询效果和材质详情。核对期间禁付；接口返回不完整、无效金额或缺商品身份时提示错误。点击支付可重新核对，不允许带失败报价上传或下单。
4. 完整报价到达后，先更新全部显示金额。比较上次用户确认的报价（首次为来源快照）；售价或分项价格变化都弹出“商品价格已变动”，显示旧/新单价。
5. 选择取消：留在确认页显示新价，不自动下单；新价仍未获同意，再次支付会重新询问。选择确认：重查报价，若再次调价则重新提示；报价稳定后记住本页已接受的报价，仍由用户点击立即支付开始下单。
6. 点击支付：同步设置 ref 锁与 UI 锁，再请求两项最新报价，覆盖停留期间再次调价的情况。查价失败或取消确认立即停止，finally 释放锁；确认后再次查价，发生变动则继续确认，报价一致后用最新 product 继续。
7. 草稿入口先扫描账号缓存同草稿待支付订单。设计签名、分项价格/总价、数量、收货人/电话/地区/详细地址全部匹配才复用；地址 id 和默认标志变化不影响复用。价格或地址改变则创建新订单，旧单保留原快照，按原有规则到期处理。
8. 新建时补齐必要商品身份；检查当前印刷版本；最多两路并发上传，逐张记录成功绑定；防止账号/设计/本地文件变化后晚到结果继续下单。复购直接复用远端资源。
9. save 返回订单详情后写缓存、广播订单更新，调用 pay，再调用微信原生能力。页面阻止返回、侧滑和重复支付。广播不再重跑草稿清空逻辑。
10. 微信取消保留待支付状态。结果不确定时按现有 0/600/1200/2000/3000ms 间隔查询服务端，仍不明确则回订单详情。成功走 order-success；已退款/退款中走详情。结果以现有状态映射处理，不把取消当成功。

## 代码审查结论

| 修改前问题 | 本次处理 |
| --- | --- |
| 草稿入口直接用保存时的价格 | 补齐两个详情查询，进入及支付前核对 |
| 复购查询失败静默旧价兜底，甚至只更新一个分项 | 两项必须完整成功，失败不允许下单 |
| 调价后直接跳新价，无用户确认 | 涨价、降价、分项调整均需确认 |
| orders 广播变化导致草稿分支 setProduct(null)，切换成加载占位再恢复 | 草稿加载移除 orders 依赖；支付中跳过重载，同来源聚焦不清空图片 |
| 待支付订单只按设计签名复用，可能付到旧价或旧地址 | 增加报价、数量和实际收货信息匹配 |
| 复购游客登录 returnTo 丢失 orderId | 保留复购完整回跳地址 |

仍需明确的现有边界：

- 两个详情查询并非服务端原子报价。客户端已在点击支付时再次核对，但上传期间服务端仍可能再次调价；彻底保证报价与实际扣款一致需要服务端 save/pay 校验报价或提供带版本/有效期的报价凭证，当前接口没有该契约。本次不新增虚构接口。
- 当前实际代码为管理端完成定位图合成：App 单层提交一张设计图，printImg2 可空；这与 AGENTS.md 中“两张工厂合成图”的旧业务描述存在冲突。本次保持现行印刷链路，不因查价改动印刷协议，需由业务与服务端单独确认描述。
- useOrders 详情失败可回本地快照、地址仓储可回本地地址，页面没有独立详情重试按钮。价格不能因此降级，始终须通过新报价核对。
- 没有可复用印刷图或明确磁环规格的旧订单，不能保证直接复购，需要返回重新选择/制作；不会猜规格后收费。

## 验证与未验证项

自动化覆盖报价涨跌、普通/磁环价格、零元、缺价、查价失败、取消确认、使用新价下单、重复点击锁、焦点重载图片保持、支付中禁止重载、旧价/旧地址待支付订单不复用，以及既有图片上传和账号隔离回归。

执行命令：

- npm run lint
- npx tsc --noEmit
- node --test features/order/pricing.test.mjs features/order/account-session.test.mjs features/order/print-image-upload.test.mjs components/screens/order/order-confirm-payment.test.mjs

结果：上述 23 项相关自动化测试通过（含多次调价与查价缓存控制回归）；TypeScript 通过；lint 无错误，19 条警告均位于未修改文件。git diff --check 通过。

额外发现既有 features/order/draft-preview.test.mjs 硬编码期待 print-v4，而当前 snapshot.ts 为 print-v6-ring，导致该用例失败；不属于本次价格/支付改动，未修改导出版本或该测试。

iOS/Android Simulator 的游客回跳、短信登录、调价弹窗截图、真实微信切换的图片连续性和取消返回均未完成：当前会话未提供技能要求的 mcp__node_repl__js / computer-use:computer-use，现有桌面驱动 status 返回 daemonRunning=false。自动化验证不能替代视觉及原生支付验证，也没有发起真实金融支付。

技能要求的 scripts/impact-report.sh 在当前仓库不存在，影响域由调用链人工核对：订单确认页面、订单金额及待支付复用；目录详情只读；DIY 仅使用既有读写/上传绑定能力；认证仅修复 returnTo。

## 2026-10-28 调价弹窗与退款窗口更新

以下内容取代上文旧弹窗文案及取消行为描述：

- 订单确认页复用 `DiyMissingForegroundDialog` 样式显示“价格变更”，正文展示本轮最新商品单价，按钮为“取消”和“继续支付”。取消先结束等待、关闭弹窗，再返回上一页；继续支付接受本轮报价，仍按既有循环重新核价。组件新增可选标题、正文及按钮文案，原有缺图确认默认行为保留。
- 页面卸载时结束未完成的报价确认 Promise。支付操作的 ref/UI 锁保持生效；等待用户选择时弹窗按钮保持可用，避免支付前调价导致所有按钮禁用、流程无法继续。新增回归测试直接执行生产确认回调及弹窗 JSX，覆盖确认和取消。
- 订单列表、详情和订单仓储的待发货退款期限缺省值，由支付后 2 小时调整为 30 分钟；服务端明确返回 `refundDeadlineAt` 时仍优先使用服务端值。现有缓存中的明确期限不作迁移。
- 待支付倒计时继续使用领域层生成的 `paymentDeadlineAt`。提交核对时移除详情页重复加 30 分钟的显示计算，确保列表与详情在同一时间归零；不修改系统 `closeWaitTime` 配置或支付过期状态判断。移除详情页倒计时调试日志。
- 支付成功页返回“我的设计”的导航更新及验收边界见 [编辑器与首页返回记录](../diy-rebuild/editor-tabs-and-transform.md)。热门作品接口与刷新更新见 [热门作品专项记录](./hot-works-model-and-refresh.md)。

本次为 JS/TS、接口字段映射及文档变更，没有修改原生模块、GLB 或 WebView Runtime，故无需重建原生包或生成 viewer bundle；没有新增持久化 key，也没有调整印刷图上传协议。

### 本次提交验证

执行 `npm run lint`、`npx tsc --noEmit`、`git diff HEAD --check`，并运行以下受影响回归：

```bash
node --test features/diy/draft/storage.test.mjs components/screens/craft/select-craft-restore.test.mjs components/screens/craft/my-design-detail-navigation.test.mjs components/screens/order/order-success-navigation.test.mjs components/screens/order/order-confirm-payment.test.mjs components/screens/order/order-countdown.test.mjs features/order/pricing.test.mjs features/order/account-session.test.mjs features/order/print-image-upload.test.mjs components/screens/tabs/hot-screen.test.mjs features/hot-works/data.test.mjs
```

本轮未进行 iOS/Android Simulator 游客/短信登录、真实微信返回、价格弹窗视觉、退款临界时间、热门作品双层 3D 和返回手势交互验收，也未生成新的 UI 截图：当前工具列表没有模拟器技能要求的 `mcp__node_repl__js` / `computer-use:computer-use` 接口。自动化结果仅覆盖代码与模拟边界，不代表原生支付及视觉验收；本轮未发起真实支付。

最终结果：以上 117 项自动化测试全部通过；TypeScript 通过；lint 为 0 错误、19 个既有警告；差异空白检查通过。草稿故障注入测试中的文件读取/预览失败日志为预期分支，相关用例通过。

## 2026-10-29 售后提示与复购入口

订单确认页顶部增加通栏提示：“定制商品无质量问题不支持退换，付款后30分钟内可退款。”内容卡片保留原横向间距。此处为文案和布局调整，价格核对及支付防重流程不变。

订单列表和详情移除“再买一单/再次购买”按钮及对应页面回调；详情待发货订单仅在可退款期限内展示退款底栏，超过期限不再保留空底栏。待收货仍可确认收货，已完成仍可删除和查看物流。领域层既有订单快照、支付及历史订单入口能力保留。

统一验证与未验证项见 [提交核对记录](./update-delivery-2026-10-29.md)。
