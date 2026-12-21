# full-server 部署契约

状态：冻结
一句话：Node 全功能服务——一个进程同域提供页面与 API/认证；开发直跑源码。

## 行为条款
- 独立运行 / 前后端分离后端默认端口 **18090**（`FULL_SERVER_PORT`，可用 `PORT` 覆盖）；开发入口端口 5173（`DEV_ENTRY_PORT`）。
- 数据：SQLite（node:sqlite，库文件在 `foundation/deploys/full-server/.local/`，不入 Git）或 Turso；SQL 系适配器同一套 SQL 可互换。
- 进程管理唯一语义（tools/api-face.mjs + kernel/compose/ports.ts）：健康 → 复用；自家僵死 → 清场重启；外来占用 → 报错不杀；空闲 → 启动常驻。
- 交付 `npm run deploy:build` 后 `node server.js` 一条命令同域提供页面与 API。
- API 响应统一经 `planApiResponse` 写回：安全头、业务头、默认 no-store、公开只读 ETag/304、`x-request-id`。
- 所有响应带 `x-request-id`（合法传入值透传，否则生成）；前端深链（如 `/accounts`）刷新回退到入口 `index.html`，`/api*` 与带扩展名的缺失静态文件仍 404。
- 声明了 `Content-Length` 且超过 1MB 的请求直接返回 413，不把超大请求体读进内存。

## 限制
- 端口被外来程序占用时报错拒绝，绝不杀外来进程。
- `.local/` 为本地私有凭据与运行状态，永不入库入 Git。

## 不支持
- 不默认多端口启动；一个产品只有一个访问地址。

## 实现
- `foundation/deploys/full-server/{build,server}`；`server.generated.ts` / `api-registry.generated.ts` 为生成物。
