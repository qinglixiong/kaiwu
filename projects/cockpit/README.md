# 驾驶舱 · 独立迁移版

从旧 `projects/cockpit/`（host 运行形态）按三目录自包含口径整片重组：零第三方依赖，Node 24+ 一条 `node server.mjs` 独立运行。

## 独立运行

```bash
cd projects/cockpit
node build.mjs && node server.mjs   # http://127.0.0.1:5203/
node check.mjs && node --test tests/*.test.mjs
```

演示账号：`admin/admin123`（全分区读写）、`operator/operator123`（business 读写）、`viewer/viewer123`（只读）。数据落 `.data/cockpit.json`。

## 核心业务保留

| 旧资产 | 本迁移项目 | 保留行为 |
|---|---|---|
| `server.mjs`（`seed` + 21 个 actions） | `backend/service.ts`、`backend/seed.ts`、`backend/http.ts` | 项目/流水/类别/交付物 CRUD 与引用保护、账号/角色/设置/审计、分区读写强制与本地持久化 |
| `shared/data/design-assets.json`、`help-topics.json` | `data/seed.json`（由 `backend/seed.ts` 读取） | 5 组 27 组件 18 配方的真实设计资产数据与 3 个方面帮助文档正文内化 |
| `modules/business/**`、`modules/manage/**`、`shared/ui/*` | `frontend/index.html`、`app.ts`、`view-model.ts`、`render.ts` | 项目台账、收支流水、类别、交付物、设计资产搜索、帮助文档、账号/角色/审计/设置的浏览器界面 |
| `tests/cockpit.test.mjs`、`tests/help.test.mjs` | `tests/contract.test.mjs`、`tests/e2e.test.mjs` | 脱离平台宿主的契约单测与独立服务端到端冒烟 |

`assets/design-tokens/` 附 `.provenance.json`；全目录对平台系统门面、根装配配置、根启动入口与平台锁文件零命中。
