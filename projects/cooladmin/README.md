# CoolAdmin 内化版 · 独立迁移版

从旧 `projects/cooladmin/` 按三目录自包含口径整片重组：零第三方依赖，Node 24+ 一条 `node server.mjs` 独立运行。

## 独立运行

```bash
cd projects/cooladmin
node build.mjs && node server.mjs   # http://127.0.0.1:5205/
node check.mjs && node --test tests/*.test.mjs
```

演示账号 `admin` / `operation` / `user`，口令均为 `123456`；登录需验证码（`/admin-api/base/open/captcha`）。状态快照落 `.data/cooladmin.json`。

## 核心业务保留

| 旧资产 | 本迁移项目 | 保留行为 |
|---|---|---|
| `shared/data.mjs`、`shared/server/server-shared.mjs`、`server-system-routes.mjs`、`server-business-routes.mjs` | `backend/data.ts`、`server-shared.ts`、`routes-system.ts`、`routes-business.ts`、`http.ts` | 原生 `/admin-api/*` 全部 40+ 路由：用户/部门/菜单/角色/参数/日志、任务/字典/空间/回收站/插件/应用用户/CRUD 示例，权限强制与本地持久化 |
| 平台 cooladmin 权限套（纯源码拷入） | `backend/permission.ts` | 拷源码内化 `isAdminRole`/`isSuperRole`/`collectPerms`/`visibleMenus`/`buildMenuTree`（AHA，逻辑重复） |
| `assets/index.html`、`app.js`、`ui.js`、`app.css`、`style.css`、`logo.png` | `frontend/index.html`、`app.ts`、`view-model.ts`、`render.ts`、`logo.png` | 验证码登录、权限菜单树、首页仪表盘与业务视图 |
| `tests/permission.test.mjs` | `tests/contract.test.mjs`、`tests/e2e.test.mjs` | 项目级三角色权限单测与独立服务端到端冒烟 |

`assets/design-tokens/` 附 `.provenance.json`；全目录对平台系统门面、根装配配置、根启动入口与平台锁文件零命中。
