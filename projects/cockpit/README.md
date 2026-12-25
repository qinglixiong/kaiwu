# 驾驶舱（cockpit）

> **身份：参考/演示项目，不是已交付的生产产品，也不是新产品模板。** 用于展示项目台账、收支流水、设计资产、帮助内容和系统管理界面的组合方式。

## 能力范围

- 项目台账、收支流水、类别和交付物管理；
- 设计资产搜索与帮助文档展示；
- 账号、角色、设置和审计样例；
- Node HTTP 服务和本地 JSON 持久化；
- 本地复制安装设计令牌能力。

演示账号：`admin/admin123`（全分区读写）、`operator/operator123`（business 读写）、`viewer/viewer123`（只读）。这些账号只用于本地演示。数据写入 `.data/cockpit.json`。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，只适用于本样例。

```bash
cd projects/cockpit
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5203/`。

## 代码地图

- `frontend/`：TypeScript 页面入口、视图模型和渲染；
- `backend/`：TypeScript HTTP、业务服务、种子数据和本地存储；
- `data/`：设计资产和帮助内容样例数据；
- `contracts/`：页面、API 和错误声明；
- `assets/`：复制安装的设计令牌能力；
- `tests/`：当前 `.mjs` 契约和端到端测试。

## 当前工程限制

当前没有 `tsconfig.json` 和本地 TypeScript 编译器依赖；构建时剥离 TypeScript 语法不等于静态类型检查。MJS 构建、检查、服务和测试入口是存量第一方源码，需按 ADR-0073 迁移。样例不提供生产级身份、审计、密钥管理、数据备份或安全运营保证。

## 修改约束

保持业务服务与页面渲染边界清晰；不要把设计资产或帮助文档样例误认为平台的唯一权威设计规范。权限和审计行为必须由后端强制并通过负向测试验证。
