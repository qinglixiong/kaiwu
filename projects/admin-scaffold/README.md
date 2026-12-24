# Scaffold 管理后台 · 独立迁移版

从旧 `projects/admin-scaffold/` 按三目录自包含口径整片重组：零第三方依赖，Node 24+ 一条 `node server.mjs` 独立运行。

## 独立运行

```bash
cd projects/admin-scaffold
node build.mjs && node server.mjs   # http://127.0.0.1:5202/
PERMISSION_SET=cooladmin PORT=5302 node server.mjs
node check.mjs && node --test tests/*.test.mjs
```

演示账号 `admin` / `chensy` / `wumin` / `sunhao`，口令均为 `admin123`（`sunhao` 停用）。状态快照落 `.data/admin-scaffold.json`。

## 核心业务保留

| 旧资产 | 本迁移项目 | 保留行为 |
|---|---|---|
| `shared/core.mjs`、`seed.mjs`、`log-view.mjs`、`zip.mjs`、`config.mjs` | `backend/core.ts`、`seed.ts`、`log-view.ts`、`zip.ts`、`config.ts` | 用户/部门/岗位/角色/菜单/字典/参数 CRUD 守卫与数据范围过滤、日志统计与热力、代码生成、ZIP 下载 |
| `shared/server/server-api-routes.mjs`、`server.mjs` | `backend/routes.ts`、`backend/http.ts`、`server.mjs` | 全部 `/api` 业务域路由、权限强制、CSV 导出与本地持久化 |
| 平台权限与领域内核（纯源码拷入） | `backend/policy.ts`、`data-scope.ts`、`domain-service.ts` 等 | 拷源码内化权限套、五种数据范围、不变量守卫、代码生成与日志统计（AHA，逻辑重复） |
| `assets/index.html`、`app.js`、`pages.js`、`ui.js`、`viz.js` | `frontend/index.html`、`app.ts`、`view-model.ts`、`render.ts` | 登录、工作台、按权限投影的 10 个管理页、用户新增、日志导出与代码导入 |
| `tests/app.test.mjs`、`log-view.test.mjs` | `tests/contract.test.mjs`、`tests/e2e.test.mjs` | 项目级内核单测与独立服务端到端冒烟 |

`assets/design-tokens/` 附 `.provenance.json`；全目录对平台系统门面、根装配配置、根启动入口与平台锁文件零命中。
