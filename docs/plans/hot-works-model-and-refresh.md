# 热门作品模型贴图与刷新

## 2026-10-28 更新

热门作品列表及详情的数据映射优先读取 `modelLink3d` 白模、`backImg` 背景贴图、`frontImg` 前景贴图。详情页将两张图片传给统一 `PhoneCaseDesignPreview`，分别用于模型的 `background` / `foreground`；没有分层图片的历史作品仍按作者原样模型渲染。`printImg1` / `printImg2` 保留成品图含义，不用作分层贴图，避免混用印刷图与设计纹理。

接口契约同步于根目录 `接口文档.openapi.json` 的 `BizPopularDesignBean` / `BizPopularDesignBeanVO`，客户端 `api/modules/openapi-types.ts` 补充对应字段。领域映射位于 `features/hot-works/data.ts`，页面仅编排展示；详情接口返回的新资源覆盖列表携带的旧回退资源。

热门页首次聚焦、切回以及重复点击已选中的热门 Tab 都会重新查询标签和作品。使用请求版本隔离过期的标签切换响应，失焦时使旧请求失效；请求失败保留已展示内容，由既有网络层提示错误，下一次点击可重试。

没有修改模型文件、查看器源码或生成 bundle，没有新增缓存或持久化键。新增四项自动化回归：新字段的列表/详情映射、历史作品兼容、详情覆盖旧资源、首次/重复点击/重新聚焦触发刷新。

本次统一检查与运行时验收限制见 [订单专项记录的本次提交验证](./order-confirm-api-and-pricing.md#本次提交验证)。尚未以真实 GLB 验证双层图片对齐、背景前景层次和 WebView 前后台恢复，自动化字段映射测试不能替代 3D 视觉验收。
