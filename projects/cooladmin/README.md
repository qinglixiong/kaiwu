# CoolAdmin 交互与权限样例（cooladmin）

> **身份：外部后台交互/权限参考样例，不是已交付的生产产品。** 用于验证验证码登录、菜单权限、系统路由和业务 CRUD 的独立实现。

## 能力范围

- 验证码登录；
- admin、operation、user 三角色菜单与接口权限；
- 系统管理和业务 CRUD 示例；
- 约 40+ 个 `/admin-api/*` 路由；
- Node HTTP 服务与本地 JSON 状态。

演示账号：`admin`、`operation`、`user`，演示密码均为 `123456`。不得用于真实身份或生产部署。验证码通过 `/admin-api/base/open/captcha` 获取；状态写入 `.data/cooladmin.json`。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，只适用于本样例。

```bash
cd projects/cooladmin
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5205/`。

## 代码地图

- `frontend/`：TypeScript 登录、菜单、仪表盘和业务视图；
- `backend/`：TypeScript 权限纯函数、系统/业务路由、鉴权、验证码和本地持久化；
- `contracts/`：角色、路由、错误和输入 Schema；
- `assets/`：复制安装的设计令牌和项目质量门；
- `tests/`：当前 `.mjs` 契约与端到端测试。

## 当前工程限制

本项目没有 `tsconfig.json` 和本地 TypeScript 编译器依赖；构建时的类型剥离不等于静态类型检查。MJS 构建、检查、服务和测试入口是存量第一方源码，需按 ADR-0073 迁移。该样例包含公开演示凭据和本地演示数据，不具备生产级身份、权限审计、密钥轮换和数据恢复保证。

## 修改约束

后端必须强制角色权限；不能只隐藏菜单或按钮。验证码、会话、权限变更和系统路由必须覆盖未授权、失效会话和异常输入测试。外部来源与许可按《法律与许可》处理，不得把“内化版”一词理解为自动不存在许可义务。
