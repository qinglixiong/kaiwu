# Scaffold 管理后台（admin-scaffold）

> **身份：参考/演示项目，不是已交付的生产产品，也不是新产品模板。** 用于展示权限套、数据范围、CRUD、日志统计和代码生成能力如何在独立样例中组合。

## 能力范围

- 用户、部门、岗位、角色、菜单、字典和参数管理；
- RBAC 与数据范围过滤；
- 日志统计、热力展示和代码生成；
- 本地 Node HTTP 服务和本地数据持久化；
- 显式复制安装 `design-tokens`、`project-gate` 资产。

演示账号：`admin`、`chensy`、`wumin`、`sunhao`，演示密码均为 `admin123`；`sunhao` 为停用样例。不得用于真实身份或生产环境。状态写入 `.data/admin-scaffold.json`。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，只适用于本样例。

```bash
cd projects/admin-scaffold
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5202/`；选择 CoolAdmin 权限样例：

```bash
PERMISSION_SET=cooladmin PORT=5302 npm start
```

## 代码地图

- `frontend/`：TypeScript 浏览器入口、视图模型和渲染；
- `backend/`：TypeScript 权限、数据范围、领域服务、路由和本地持久化；
- `contracts/`：菜单、角色、数据范围、Schema 和错误声明；
- `assets/`：本地复制的共享能力；
- `tests/`：当前 `.mjs` 契约和端到端测试。

## 当前工程限制

本样例没有 `tsconfig.json` 或本地 TypeScript 编译器依赖；Node 原生类型剥离/转译不构成静态类型检查。`build.mjs`、`check.mjs`、`server.mjs` 和 `.mjs` 测试属于存量第一方 MJS，需按 ADR-0073 迁移，不得新增同类源码。样例不提供生产级身份、审计、数据备份、密钥和安全运营保障。

## 修改约束

数据范围必须由后端强制执行；租户/角色/菜单不能只靠前端控制。代码生成输出必须限定在项目目录并验证路径。涉及权限、数据范围、导出或代码生成时，补充越权和路径安全反例测试。
