# 管理后台演示 · 独立迁移版

从旧 `projects/admin-demo/` 按三目录自包含口径整片重组：零第三方依赖，Node 24+ 一条 `node server.mjs` 独立运行。

## 独立运行

```bash
cd projects/admin-demo
node build.mjs                  # TS -> .mjs
node server.mjs                 # http://127.0.0.1:5201/
ADMIN_ENTRY_MODE=split PORT=5301 node server.mjs   # 管理口 /admin-api
node check.mjs && node --test tests/*.test.mjs
```

演示账号：`admin/admin123`（全菜单+写）、`manager/manager123`（用户/角色/报表+写按钮，无系统设置）、`viewer/viewer123`（只读三菜单，后端强制 403）。用户与口令哈希落 `.data/admin-demo.json`，会话在进程内。

## 核心业务保留

| 旧资产 | 本迁移项目 | 保留行为 |
|---|---|---|
| `shared/core.mjs` + D09 权限门面 | `backend/policy.ts`、`backend/service.ts` | RBAC 通配 `'*'`、三角色权限表、导航剪枝、sha256+salt、用户 CRUD 与角色变更 |
| `server.mjs` | `backend/http.ts`、`server.mjs` | single/split 入口形态、`/api` `/admin-api` `/app-api` 三分、Bearer/Cookie 鉴权与后端权限强制 |
| `assets/index.html`、`app.js`、`ui.js`、`style.css` | `frontend/index.html`、`app.ts`、`view-model.ts`、`render.ts` | 登录页、侧栏、角色差异菜单/按钮、用户表格、新建与改角色交互 |
| `project.json`、`tests/admin-demo.test.mjs` | `contracts/`、`tests/contract.test.mjs`、`tests/e2e.test.mjs` | 声明集中化；项目级单测与独立进程端到端冒烟 |

资产 `assets/design-tokens/` 为显式拷入并附 `.provenance.json`；升级须显式同步。全目录对平台系统门面、根装配配置、根启动入口与平台锁文件零命中。
