# 业务装配套试点 · crud-kit

验证 S26 的核心主张：**一份资源契约声明，自动获得增删改查 / 权限 / 数据范围 / 校验 / 审计 / 通用页 / 表声明 / OpenAPI / 菜单种子**，业务侧不再手写重复 CRUD。

## 怎么跑

```bash
# 启动示例（默认 http://localhost:4310）
node example/crud-kit/server.mjs

# 跑端到端测试（页面 + 六动作 + 权限/校验/乐观锁/删除）
node --test example/crud-kit/tests/example.test.mjs
```

> 示例身份用请求头 `x-user-id: admin|staff` 模拟；正式项目替换为登录会话与权限中心，**不要把角色权限放进前端**。

## 两份业务文件做了什么

| 文件 | 行数 | 职责 |
| --- | ---: | --- |
| `products.mjs` | 31 | B07 资源契约（字段/必填/唯一/查询/枚举/时间戳/审计/数据范围）＋ D01 纯守卫 `priceCap` |
| `server.mjs` | 158 | C05 装配根（选源/路由/策略/守卫/审计/身份）＋ 静态页与 HTTP 薄适配 |
| `public/app.js` + `app.css` | 110 | 示例页薄交互（收集表单 → 调六动作 → 刷新），不含业务规则 |

没有手写：列表查询、分页、校验、唯一性检查、权限判断、数据范围过滤、乐观锁、审计、插入/更新/删除 SQL/存储调用、页面列与表单结构。这些全部由已有层提供：

- **B07** 契约与动作协议 → 派生权限点、动作路由、统一错误格式
- **D01** 通用字段规则与守卫；**D09** 权限/数据范围；**D06** 乐观锁
- **C01** 通用 CRUD 用例（鉴权→校验→范围→守卫/唯一性→保存→审计）
- **C05** 装配根 `createCrudApplication`（StoreRegistry + defineRoutes + 多租户落章）
- **E02/E04** 契约派生的表声明（含 `REAL`、布尔、JSON、`version` 列）与内存/SQLite 存储源
- **A01/A03/A06** 通用页投影与纯 HTML、状态 thunk、CrudClient
- **I02** `tableFromContract` / `menuSeedFromContract` / `openApiFromContract` 生成物

## 对外六动作 API（全部 POST JSON）

`/api/products/{list,page,info,add,update,remove}`

请求头 `x-user-id: admin`（全权）或 `staff`（只读）。`update/remove` 传 `version` 做乐观锁，旧版本返回 `409`；校验错误返回 `400 { fields }`；守卫拦截返回 `422 RULE_VIOLATION`；无权限 `403`；未登录 `401`。

## 提效对照（同一仓库内的手写版）

`example/admin-scaffold` 手写版：6 个后端文件 **996 行** + 5 个前端文件 **1177 行**，共 **2173 行**（含用户/角色/菜单/日志/代码生成等更全场景，非同一业务量，仅作量级参照）。
`example/crud-kit` 试点：业务声明 `products.mjs` **31 行** + 装配/HTTP 薄层 `server.mjs` **158 行** + 示例页 **110 行** = **299 行**，其中真正的业务声明只有 31 行；新增一个资源只需再写一份同样结构的契约文件。

## 边界与下一步

- 不是低代码平台，不提供拖拽建模；不自动改库，表声明只生成 DDL 供迁移流程使用。
- 示例使用内存源；把 `createMemoryDataSource` 换成 `createSqliteStore` + `createSqlDataSource` 即可切到 SQLite（I03 双存储等价测试已验证），生产数据库同理经 E04 适配器接入。
- 示例未启用多租户路由（`tenantId` 仅声明为只读占位），启用时由 C05 多租户路由按租户缓存模块并强制落章 `tenantKey`；数据范围可接 D09 `resolveDataScope` 与 `ownerField/deptField`。
- 真实项目应把 `x-user-id` 演示头换为登录态解析，并把 `ownerId/deptId` 由身份注入或设为表单字段。