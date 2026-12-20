# Scaffold 管理后台 · 内化演示（完整可运行）

把开源脚手架 **scaffold-master**（`github.com/wbr664393425-lgtm/scaffold-master`，Spring Boot + Vue，MIT，用户自有项目）
按「内化」技能 refactor 深度内化进开物骨架的**示例应用**：权限判定与数据范围走 **D09 内核 scaffold-master 套**（纯函数），
本应用只做编排与界面，消费骨架层但不被骨架层表当作业务层。

## 启动

```bash
cd example/admin-scaffold
node server.mjs            # 默认 http://localhost:8790
PORT=8795 node server.mjs  # 换端口（8790 被占用时）
```

零依赖（Node 原生 http），无需 npm install。浏览器打开提示的地址即可。

## 演示账号（口令均 admin123）

| 账号 | 角色 | 数据范围 | 可见用户 | 菜单 |
|---|---|---|---|---|
| admin | 超级管理员 super_admin | 全部 ALL | 1,2,3（全部） | 全部 |
| chensy | 系统管理员 sys_admin | 本部门及以下 DEPT_AND_CHILD | 1,2 | 系统管理 |
| wumin | 业务管理员 biz_admin | 本部门 DEPT | 3（仅自己） | 工作台/用户/部门/字典 |

## 肉眼验收（等价证据的人眼版）

1. admin 登录 → 工作台显示「可见用户 3/3」，用户管理见 3 人，全部菜单＋写按钮。
2. chensy 登录 → 用户管理只见 2 人（admin、chensy，同属平台架构部），数据范围提示「部门[5]＋本人」。
3. wumin 登录 → 用户管理只见 1 人（自己），菜单只剩工作台/用户/部门/字典；直接调 `GET /api/roles` 返回 **403**（后端强制，前端藏菜单只是体验层）。
4. 部门管理 → 组织树（ancestors 链支撑「本部门及以下」）；字典管理 → 色板；参数配置 → 键值表。

## 内化范围与边界（诚实声明）

**本批已内化并验证等价**：认证登录、RBAC 权限判定（super_admin bypass / 状态门 / 权限点）、
五种数据范围（ALL/DEPT/DEPT_AND_CHILD/CUSTOM/SELF）解析与行过滤、菜单可见与三级树、
组织/岗位/角色/字典/参数的只读管理面。等价证据见 D09 内核测试（Golden Master＋plant-violation＋双跑）与本应用 API 测试。

**已登记技术债延后**（见 技术债台账 TD-0005）：代码生成器（information_schema→模板→ZIP）、
操作/登录日志完整查询 UI、GSAP 可视化（PermissionTrace/MenuStarMap 等）、全页面像素级 parity、写操作 CRUD 闭环。
这些页面在本演示中显示「已登记延后」占位，不冒充已完成。

## 与源项目的关系

- 内核＝按源项目 `SystemDataScopeResolver`/`SystemPermissionResolver`/菜单可见规则**规格重实现**（非源码翻译），落 D09。
- 种子数据事实取自源 `V1/V2 SQL`；演示给非超管角色样例菜单授权以便观察数据范围（原种子仅超管有菜单）。
- 决策见 `skeleton/J_governance/J02_docs/adr/0004-scaffold-master权限与数据范围套.md`；登记见 `内化登记.json` scaffold-master 条目。