# 内化版 CoolAdmin · 可运行（2026-12-21）

按 `../表现契约.md` 复刻 cool-admin 的界面结构与文案，底层权限判定全部走我们骨架的 D09 内核（`collectPerms` / `visibleMenus` / `buildMenuTree` / `isAdminRole` / `isSuperRole`）。

## 运行

统一从仓库根启动（不再单独占端口）：

```bash
node 启动.mjs
# 浏览 http://localhost:5180/cooladmin/
```

项目位于 `projects/cooladmin/`，按标准项目结构声明（project.json / modules / pages / server.mjs / assets / tests）；运行时为独立界面项目（`runtime: standalone`），自带登录页与界面，不套用 `host` 通用宿主；本仓开发期由统一开发服务按 `/cooladmin/` 前缀托管便于单地址联调（装配不代表项目归属平台，独立部署走交付构建）。映射与表现契约证据由 Git 历史跟踪（原 `example/` 目录已清理）。

打开 `http://localhost:5180/cooladmin/`（与全部项目同一入口，无私有端口）：

- 登录页：Logo + 「Cool Admin」+ 描述「快速开发后台权限管理系统」+ 用户名/密码/验证码 + 登录 + Copyright © COOL
- 演示账号：`admin/123456`（超管，看全部）、`operation/123456`（运营：用户/角色/菜单+新建用户）、`user/123456`（普通：工作台+用户只读）
- 验证码：演示环境直接显示在验证码框（真 cool-admin 是图形验证码，此处为可测性的简化）

## 验什么

1. **用 user 登录** → 左侧只有「工作台 / 用户管理」，用户页无「新建用户」按钮；直接调 `admin-api/base/sys/role/list` 返回 `1001 无权限`
2. **用 admin 登录** → 左侧「工作台 / 系统管理（用户/角色/菜单）」，用户页有「新建用户」按钮
3. **对比 cool-admin**：同一套登录页文案与主界面布局（左 255px 侧栏 + 顶栏 + 标签页 + 内容区）

## 底层已内化（不是搬源码）

| 能力 | 我们的层 | 证据 |
|---|---|---|
| 权限判定 checkPerm（or/and） | D09 | `policy-kernel.test.mjs` |
| 用户-角色-菜单/按钮模型 | D09 `menu-model.mjs` | `menu-model.test.mjs` |
| 登录/验证码/会话、用户/角色/菜单接口 | 例：application + B07 契约命名 | `server.mjs`（Node 原生） |
| 权限视图（角色/超管/菜单树） | `data.mjs` 调 D09 | `tests/permission.test.mjs` |

## 与原 cool-admin 的差异（已知、记录在案）

- 数据为内存演示（重启即失）；无真实数据库（按映射方案 E 域规划）
- 验证码为文字显示（无图形 captcha 图片）
- Vue 页面/路由仅复刻「登录页+主界面+用户/角色/菜单列表」核心场景，其余页面未搬
- 未做的更完整能力见 `技术债台账.json` TD-0003 / TD-0004

## 测试

```bash
node --test tests/permission.test.mjs
```
