# 业务装配套 · 独立迁移版

从旧 `projects/crud-kit/`（host 运行形态）按三目录自包含口径整片重组：零第三方依赖，Node 24+ 一条 `node server.mjs` 独立运行。

## 独立运行

```bash
cd projects/crud-kit
node build.mjs && node server.mjs   # http://127.0.0.1:5206/
node check.mjs && node --test tests/*.test.mjs
```

演示账号 `admin` / `sales` / `viewer` / `review1` / `review2`，口令均为 `123456`；租户头 `x-tenant: t1|t2`。状态快照落 `.data/crud-kit.json`。

## 核心业务保留

| 旧资产 | 本迁移项目 | 保留行为 |
|---|---|---|
| `shared/business.mjs`、`products.mjs`、`retail-module.mjs` 的契约声明 | `contracts/resources.schema.json`、`constants.json`、`types.d.ts`、`*.schema.json` | 14 个资源契约、RBAC 权限表、订单状态/收款上限/自动化规则、模块清单声明（纯声明） |
| `shared/business.mjs`、`business-server.mjs`、`products-server.mjs` | `backend/service.ts`、`backend/order-ops.ts`、`backend/http.ts`、`backend/seed.ts` | 契约驱动 CRUD、字段加密与脱敏、软删除恢复、租户隔离、行级数据范围、工作流 submit/pay/cancel、主从下单与库存事务回滚/幂等、Outbox 自动化、两级审批、报表、模块清单与多语言 |
| `assets/app.js`、`app.css` | `frontend/index.html`、`app.ts`、`view-model.ts`、`render.ts` | 登录、14 资源导航、表格与新增、订单流程按钮、主从下单与审批、报表/模块视图 |
| `tests/business*.test.mjs` | `tests/contract.test.mjs`、`tests/e2e.test.mjs` | 脱离平台宿主的契约单测与独立服务端到端冒烟 |

`assets/design-tokens/` 附 `.provenance.json`；全目录对平台系统门面、根装配配置、根启动入口与平台锁文件零命中。
