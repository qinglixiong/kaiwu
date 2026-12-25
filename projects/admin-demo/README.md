# 管理后台演示（admin-demo）

> **身份：参考/演示项目，不是已交付的生产产品，也不是新产品模板。** 本项目用于验证独立产品、RBAC、菜单投影和用户管理的基本实现。不要直接复制本项目目录结构作为其他产品的强制架构。

## 能力范围

- 管理员、经理、只读用户三种演示角色；
- RBAC 权限计算、导航剪枝和后端权限强制；
- single/split 入口模式，提供 `/api`、`/admin-api`、`/app-api`；
- 用户管理和本地持久化；
- 显式复制安装 `design-tokens` 能力资产，并记录 `.provenance.json`。

演示账号：`admin/admin123`、`manager/manager123`、`viewer/viewer123`。这些公开演示凭据不得用于真实用户或生产部署。数据写入 `.data/admin-demo.json`。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，这是本样例的运行要求，不是 Kaiwu 全平台运行时标准。

```bash
cd projects/admin-demo
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5201/`；split 模式示例：

```bash
ADMIN_ENTRY_MODE=split PORT=5301 npm start
```

## 代码地图

- `frontend/`：TypeScript 浏览器入口、视图模型和渲染；
- `backend/`：TypeScript HTTP、权限策略和业务服务；
- `contracts/`：角色、权限、错误和输入契约；
- `assets/`：显式复制的共享能力资产；
- `tests/`：当前 `.mjs` 契约和端到端测试；
- `build.mjs`、`check.mjs`、`server.mjs`：当前第一方 MJS 工具/宿主入口。

## 当前工程限制

- 业务源码主要为 TypeScript，但仓库没有 `tsconfig.json` 和本地 TypeScript 编译器依赖；当前 `build.mjs` 的类型剥离/转译不等于静态类型检查。
- `build.mjs`、`check.mjs`、`server.mjs` 和 `.mjs` 测试是现存第一方 MJS，属于 ADR-0073 的迁移对象；不得新增同类 MJS 源码。
- `package.json` 当前没有第三方依赖；新增依赖须按许可、安全和维护状态审查。
- 这是演示实现，不具备生产身份、审计、密钥管理、数据备份和安全运营保证。

## 修改约束

保持权限在后端强制执行，不能只隐藏前端菜单；角色降权、split 入口和未授权访问必须有负向测试。数据和秘密不得提交。修改后至少运行 `npm run check` 与 `npm test`，并报告实际退出码和最终 SHA。
