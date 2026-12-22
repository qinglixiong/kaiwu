# 管理后台演示（完整可运行）

开物脚手架的**示例应用**：消费骨架层，演示「权限内核真能跑、不同角色看到不同东西、前后台入口可配置」。

## 启动

统一从仓库根启动（不再单独占端口）：

```bash
node 启动.mjs
# 浏览 http://localhost:5180/admin-demo/
```

项目位于 `projects/admin-demo/`，按标准项目结构声明（project.json / modules / pages / server.mjs / assets / tests）；运行时为独立界面项目（`runtime: standalone`），自带登录页与界面，不套用 `host` 通用宿主；本仓开发期由统一开发服务按 `/admin-demo/` 前缀托管便于单地址联调（装配不代表项目归属平台，独立部署走交付构建）。

演示账号（登录后切账号看菜单差异）：

| 账号 | 口令 | 角色 | 能看到 |
|---|---|---|---|
| admin | admin123 | 管理员 | 全部菜单 + 写按钮，通配权限 |
| manager | manager123 | 经理 | 用户/角色/报表，含新建/编辑按钮，无系统设置 |
| viewer | viewer123 | 访客 | 工作台/用户/报表，无写按钮 |

## 看什么（肉眼验收）

1. 用 viewer 登录 → 只看到 3 个菜单，用户管理下**没有**「新建/编辑」按钮。
2. 用 admin 登录 → 5 个菜单全在，用户管理下有写按钮。
3. viewer 直接调 `POST /api/users` → 返回 403「无权新建用户」（后端强制校验，前端藏按钮只是体验层）。
4. 切入口形态（见下）→ 同一套权限行为不变。

## 入口形态（S18 落地）

```bash
# single：管理口与页面同端口 /api（默认）
node server.mjs

# split：管理口独立命名空间 /admin-api（可独立部署到另一端口/子域）
ADMIN_ENTRY_MODE=split PORT=8789 node server.mjs
```

接口命名空间三分：`/admin-api`（管理）｜`/app-api`（前台）｜静态资源。入口形态只影响装配，权限内核与业务代码一行不改。

## 它消费了骨架的什么

- **D09 权限内核**：`shared/core.mjs` 用 `createPolicySet` + `createEnforcer` 做 `can()` 判定——模型即配置、策略即数据、零框架依赖。
- **F04 口径**：口令策略、角色权限表结构对齐 `auth.md` 冻结契约（演示用 sha256+salt，生产换 F04 的 PBKDF2 适配器）。
- **A01 页面结构**：`page.console.html` 的 header/nav/main slot 语义。
- **C05 装配根**：入口形态配置对应 `deployment.mjs` 的「只选实现、不写业务规则」。

## 边界

这是**示例应用**，非生产后台：用户/会话存内存（重启即失）、口令哈希是演示级、无 CSRF/限流。生产环境应换成 F04 真适配器 + 持久库 + 完整安全头。骨架本身（D09/D08/F04）不受这些演示限制。

## 测试

```bash
node --test tests/demo.test.mjs   # 5 项：登录/角色差异/D09判定/CRUD/角色封闭
```
