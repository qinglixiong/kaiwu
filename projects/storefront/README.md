# 商城前台（storefront）

> **身份：独立产品结构和存储适配器参考样例，不是已交付的生产商城。** 用于验证产品脱离平台运行、商品/订单流程、会话/CSRF 和 file/SQLite 存储 Adapter。

## 能力范围

- 商品目录和订单管理；
- admin 可写、viewer 只读；
- 会话与 CSRF 保护；
- file 和 `node:sqlite` 两种本地存储适配器；
- 通过环境变量切换存储后端；
- 显式复制安装设计令牌和项目质量门能力。

演示账号：`admin/admin123`（可写）、`viewer/viewer123`（只读）。不得用于真实用户或生产环境。默认数据写入 `.data/`。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，这是本样例 Node 运行时要求，不是 Kaiwu 全平台运行时标准。

```bash
cd projects/storefront
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5198/`。切换 SQLite：

```bash
STOREFRONT_BACKEND=sqlite npm start
```

## 代码地图

- `frontend/`：TypeScript 商品/订单视图模型、渲染和浏览器入口；
- `backend/`：TypeScript HTTP、服务、认证、file/SQLite Adapter 和存储工厂；
- `contracts/`：商品、订单、登录、状态和错误契约；
- `assets/`：复制安装的设计令牌和项目质量门；
- `tests/`：当前 `.mjs` 契约、端到端和后端切换测试。

## 当前工程限制

本项目没有 `tsconfig.json` 和本地 TypeScript 编译器依赖；`stripTypeScriptTypes` 只剥离/转译类型语法，不执行静态类型检查。MJS 构建、检查、服务和测试入口属于存量第一方源码，需按 ADR-0073 迁移。file/SQLite Adapter 是本地样例，不能自动视为生产级数据库方案。

## 修改约束

商品/订单状态和输入校验以 `contracts/` 为准；会话和 CSRF 必须由后端强制。file 与 SQLite 的行为差异、失败回滚和数据兼容必须测试。任何生产部署、真实支付或用户数据都不属于本样例默认授权。
