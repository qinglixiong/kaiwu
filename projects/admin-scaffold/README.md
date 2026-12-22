# Scaffold 管理后台 · 内化演示（全量可运行）

把开源脚手架 **scaffold-master**（`github.com/wbr664393425-lgtm/scaffold-master`，Spring Boot 3.5 + Vue3，MIT，用户自有项目）
按「内化」技能 refactor 深度内化进开物骨架的**示例应用**：权限判定、数据范围、代码生成、日志统计、CRUD 守卫全部走
**D09 内核 scaffold-master 套**（纯函数），本应用只做编排与界面（珍珠玻璃主题＋GSAP 可视化），消费骨架层但不被骨架层表当作业务层。

## 启动

统一从仓库根启动（不再单独占端口）：

```bash
node 启动.mjs
# 浏览 http://localhost:5180/admin-scaffold/
```

项目位于 `projects/admin-scaffold/`，按标准项目结构声明（project.json / modules / pages / server.mjs / assets / tests）；运行时为独立界面项目（`runtime: standalone`），自带登录页与界面，不套用 `host` 通用宿主；本仓开发期由统一开发服务按 `/admin-scaffold/` 前缀托管便于单地址联调（装配不代表项目归属平台，独立部署走交付构建）。

零依赖（Node 原生 http），无需 npm install。浏览器打开提示的地址即可。GSAP 走 CDN（离线时可视化静态降级，其余功能不受影响）。

## 演示账号（口令均 admin123）

| 账号 | 角色 | 数据范围 | 可见用户 | 菜单 |
|---|---|---|---|---|
| admin | 超级管理员 super_admin | 全部 ALL | 1,2,3,4,5（全部） | 全部 |
| chensy | 系统管理员 sys_admin | 本部门及以下 DEPT_AND_CHILD | 1,2 | 系统管理 |
| wumin | 业务管理员 biz_admin | 本部门 DEPT | 3（仅自己） | 工作台/用户/部门/字典 |
| hanxue / sunhao | 普通成员 | — | — | sunhao 停用，无法登录（状态门演示） |

## 全量功能（S21 已偿还 TD-0005）

- **工作台**：数据范围/可见用户/菜单/角色部门/24h 操作登录读数＋近 7 天趋势。
- **用户管理**：部门树筛选＋列表/看板双视图＋搜索分页；新增/编辑/重置密码/删除完整闭环；内置管理员禁删、账号唯一、密码 6-64 位守卫。
- **角色管理**：权限字符＋五种数据范围＋菜单权限分配；内置角色禁改删、已分配用户禁删、编码唯一。
- **部门管理**：组织树（ancestors 链）；新增下级/编辑/删除；有下级或关联用户禁删。
- **岗位 / 菜单 / 字典 / 参数**：全套 CRUD＋各自守卫（编码/键名/类型唯一，内置参数禁删，菜单三级 dir/menu/btn）。
- **操作日志**：筛选/分页/统计卡片（总量/失败/成功率/平均/P95/活跃用户）/趋势（24h/7d/30d）/当日模块泳道/CSV 导出/清理。
- **登录日志**：筛选/分页/统计/趋势/星期×小时热力图/失败告警（阈值 5，guest@10.0.0.99 演示告警源）/CSV 导出/清理。
- **代码生成**：导入库表（biz_product/biz_order/biz_customer/sys_notice）→ 预览 7 文件（entity/mapper/service/controller/api.ts/index.vue/menu.sql）→ 下载 ZIP。
- **酷炫图谱**：GSAP 六图——数据范围决策神经网络（NeuralNet）/权限链路追踪（PermissionTrace）/菜单星图（MenuStarMap）/岗位阶梯（PostLadder）/字典色板（DictSwatchbook）/代码生成管线（GeneratorPipeline），数据取自真实内核。

## 肉眼验收（等价证据的人眼版）

1. admin 登录 → 工作台「可见用户 5/5」，用户管理见 5 人，全部菜单＋写按钮。
2. chensy 登录 → 用户管理只见 2 人（admin、chensy，同属平台架构部），数据范围提示「部门[5]＋本人」。
3. wumin 登录 → 用户管理只见 1 人（自己），菜单只剩工作台/用户/部门/字典；直接调 `GET /api/roles` 返回 **403**（后端强制，前端藏菜单只是体验层）。
4. 用户管理新增一个用户 → 列表出现 → 编辑改名 → 重置密码 → 用新密码可登录 → 删除消失。删内置管理员 admin → 提示「内置管理员不允许删除」。
5. 代码生成 → 导入 biz_product → 预览 7 文件 tab 切换 → 下载 ZIP（解压见 7 文件）。
6. 登录日志 → 热力图＋失败告警面板（10.0.0.99）；操作日志 → 模块泳道＋趋势切换。

## 内化范围与边界（诚实声明）

**已内化并验证等价**：认证登录、RBAC 权限判定、五种数据范围解析与行过滤、菜单可见与三级树、
组织/岗位/角色/字典/参数全套 CRUD＋校验守卫、代码生成器（7 文件模板→预览→ZIP）、操作/登录日志查询统计热力泳道 CSV、GSAP 六图。
等价证据见 D09 内核测试（Golden Master＋plant-violation＋双跑＋纯断言 harness）与本应用 API 测试（10 绿），门禁 73/73。

**诚实口径**：全页面 parity 是**设计语言忠实还原**（珍珠玻璃令牌/配色/圆角/阴影/布局范式取自源 tokens.css 逐字），
**非认证的字节级像素一致**——源是 Vue3+Element Plus 组件库渲染，本实现是零依赖原生 DOM，组件级像素客观不可能逐字节相同。

## 与源项目的关系

- 内核＝按源项目 `SystemDataScopeResolver`/`SystemPermissionResolver`/`GeneratorService`/`MonitorStatsService`/`SystemManagementService` 写保护守卫**规格重实现**（非源码翻译），落 D09。
- 种子数据事实取自源 `V1/V2 SQL`；演示给非超管角色样例菜单授权以便观察数据范围（原种子仅超管有菜单）。
- 决策见 `platform/governance/J02_docs/adr/ADR-0004`（权限＋数据范围）与 `ADR-0005`（全量补齐）；登记见 `内化登记.json` scaffold-master 条目；逐层映射见 `映射方案.md`。