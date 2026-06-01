# 架构设计

## 分层结构

- `app/`：Expo Router 页面壳，通常只导出对应 screen。
- `components/screens/`：页面主体和业务交互。
- `components/*`：可复用 UI 与领域组件。
- `features/*`：业务仓库、类型、hook、数据转换。
- `api/`：HTTP client、接口模块、鉴权和错误处理。
- `hooks/`：跨模块通用 hook。
- `utils/`：路由参数、远端数据归一化、机型匹配等工具。

## 状态和持久化

- DIY 草稿：
  - 索引存储在 AsyncStorage。
  - 草稿 JSON 和图片素材存储在 `expo-file-system` document 目录下。
  - 当前激活草稿 ID 单独存储。
- 订单：
  - 按账号 scope 缓存在 AsyncStorage。
  - 登录态缺失时 `loadOrderRecords` 会清空本地订单缓存并返回空数组。
- 启动门禁：
  - 隐私协议和新人礼包处理状态存储在 AsyncStorage。

## 核心流程图

```mermaid
flowchart TD
  A["首页 HomeEntryOverlay"] --> B{"隐私协议已同意?"}
  B -- "否" --> C["展示隐私协议"]
  B -- "是" --> D["识别当前手机型号"]
  D -- "支持" --> E["创建/恢复 DIY 草稿"]
  D -- "不支持/未识别" --> F["展示设备 sheet"]
  E --> G["工艺页三步"]
  G --> H["DIY 编辑器"]
  H --> I["提交设计: 保存图并返回"]
  I --> G
  G --> J["提交订单"]
  J --> K["订单确认/微信支付"]
  K -- "支付成功" --> L["订单进入待发货"]
  L --> M["我的设计展示订单关联草稿"]
```

## 重大架构决策

| 日期 | 决策 | 说明 |
| --- | --- | --- |
| 2026-06-02 | 我的设计由订单驱动 | 不再用草稿 `ready` 判断“我的设计”，避免编辑器提交即出现在我的设计。 |
| 2026-06-02 | 品牌 logo 统一接口字段 | `/v1/bizBrand/findAllBySearch` 的 `brandLogo` 映射到 `logoUri`/`brandLogoUri`，列表和详情优先显示远端 logo。 |
| 2026-06-02 | 弹窗互斥和路由清理 | 页面跳转前必须关闭当前页弹窗/浮层，避免多个 sheet/modal 叠加。 |
| 2026-06-02 | 3D 预览保持 WebView + Three.js | 当前渲染方式依赖本地 bundle 和纹理 atlas，加载期间必须展示 loading，不允许白屏等待。 |

