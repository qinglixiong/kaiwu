# hotbox 部署契约

状态：冻结
一句话：热铁盒托管——静态 CDN + 云函数 + KV，一条命令部署，无 Node 服务器。

## 行为条款
- 页面走静态 CDN；`/api` 动作走云函数（`server/entry.ts` + 平台注入的 `HotboxDatabase`）。
- 数据适配器用 kv（值 ≤65535 字符、键名 ASCII，见 kv 契约）；认证动作与 full-server 共用同一套动作分发。
- 构建产物为静态文件 + 云函数，上传即上线；不做 SSR、无 Node API routes。

## 限制
- 受热铁盒平台限制：云函数不支持第三方 npm 库（Node 云函数）；KV 值上限 65535 字符；仅文本协议动作。
- 响应头（Cache-Control 等）由 `ApiResult.headers` 声明、部署层落地；云函数入口与 full-server 共用 `planApiResponse`（安全头 / 默认 no-store / ETag / 304 / cookie），且模块级 API 装配只创建一次。

## 不支持
- 不支持长驻进程、WebSocket、定时任务。

## 实现
- `foundation/deploys/hotbox/{build,server}`；`server.generated.ts` / `api-registry.generated.ts` 为生成物，勿手改。
