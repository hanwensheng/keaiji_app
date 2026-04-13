# keaiji_app

一个基于 Expo Router 的移动端项目骨架，已经移除了初始化模板里的演示页面和教学组件，保留了后续开发最常用的基础能力：

- 底部三个主 tab 路由
- 明暗主题基础组件
- `api` 目录统一管理的 Axios 请求层
- 统一封装的 WebSocket 客户端
- `.env.development` / `.env.production` 环境区分

## 启动

```bash
npm install
npm run start
```

## 环境变量

项目使用 Expo 的 `EXPO_PUBLIC_*` 变量：

```bash
EXPO_PUBLIC_APP_ENV=development
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3000/api
EXPO_PUBLIC_WS_BASE_URL=ws://127.0.0.1:3000/ws
EXPO_PUBLIC_API_TIMEOUT=15000
```

真机调试时，不要使用 `127.0.0.1`，改成局域网 IP 或真实域名。

## 网络层

- HTTP 入口：`api/client.ts`
- 拦截器：`api/interceptors.ts`
- WebSocket：`api/websocket.ts`
- 统一导出：`api/index.ts`

业务接口建议统一新增在 `api/modules` 目录下。
