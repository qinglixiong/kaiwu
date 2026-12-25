# 商城前台迁移样例（migrated-storefront）

> **身份：旧项目迁移和产品自治验证样例，不是独立生产产品。** 用于验证旧 storefront 的核心业务在脱离平台宿主后仍能运行，并比较 file/SQLite Adapter。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，只适用于该样例。

```bash
cd examples/migrated-storefront
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5198/`。通过 `STOREFRONT_BACKEND=file|sqlite` 切换本地存储，通过 `PORT` 和 `STOREFRONT_DATA_FILE` 配置端口和数据文件。演示账号仅用于本地验证。

## 迁移范围

- 商品目录和订单用例；
- 登录、角色、会话和 CSRF；
- 项目本地 file/SQLite Adapter；
- `contracts/` 中的类型、Schema、常量和错误声明；
- 显式复制安装的设计令牌能力。

## 当前工程限制

当前无 `tsconfig.json` 和本地 TypeScript 编译器依赖；Node 原生类型剥离不等于静态类型检查。MJS 构建、服务、检查和测试入口属于存量第一方源码，需按 ADR-0073 迁移。该项目只证明特定迁移样例可独立运行，不证明所有产品都必须使用相同目录结构、Node 运行时或存储方案。

## 修改约束

保留产品本地数据所有权和适配器边界。file/SQLite 切换、错误恢复、状态一致性和 CSRF 必须有测试。不要把迁移历史文档作为新产品架构标准。
