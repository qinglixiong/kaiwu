# 业务装配套（crud-kit）

> **身份：复杂业务能力参考/验证项目，不是已交付的生产产品，也不是平台强制模板。** 用于验证契约驱动 CRUD、租户隔离、数据范围、订单流程、审批和 Outbox 的组合。

## 能力范围

- 14 个资源的契约驱动 CRUD；
- RBAC、租户隔离和行级数据范围；
- 订单状态流转、主从下单和库存回滚/幂等；
- 两级审批、报表和 Outbox 自动化；
- 本地 Node HTTP 服务和本地持久化。

演示账号：`admin`、`sales`、`viewer`、`review1`、`review2`，演示密码均为 `123456`；租户头使用 `x-tenant: t1|t2`。不得用于真实身份或生产环境。数据写入 `.data/crud-kit.json`。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，只适用于本样例。

```bash
cd projects/crud-kit
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5206/`。

## 代码地图

- `frontend/`：TypeScript 资源、订单、审批和报表视图；
- `backend/`：TypeScript CRUD 服务、订单操作、HTTP、种子和本地存储；
- `contracts/`：资源、权限、订单状态、Schema 和错误声明；
- `assets/`：复制安装的设计令牌和项目质量门；
- `tests/`：当前 `.mjs` 契约和端到端测试。

## 当前工程限制

本项目没有 `tsconfig.json` 和本地 TypeScript 编译器依赖；当前构建转译不等于静态类型检查。MJS 构建、检查、服务和测试入口是存量第一方源码，需按 ADR-0073 迁移。当前持久化和身份体系是样例实现，不代表生产级事务、审计、密钥管理、备份和多租户安全已经完成。

## 修改约束

租户隔离、行级范围、库存事务回滚、幂等、审批权限和 Outbox 一致性属于关键正确性边界。任何相关修改必须覆盖跨租户越权、重复请求、失败回滚、并发和权限反例；不得因样例定位而降低已声明的核心行为测试。
