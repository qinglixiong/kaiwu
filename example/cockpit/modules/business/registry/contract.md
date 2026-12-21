# 模块契约 · registry（信息中枢）

状态：演进中
一句话：驾驶舱业务主模块——项目表、流水台账、类别表、交付物回放的唯一登记与查询面。

## 接口面（module.ts 声明事实）
- `id: 'registry'`（= 目录名）· 分区 `business/` · `order: 15` · icon `data`
- 页面（pages/<id>/，id = 目录名）：
  - `projects` 项目表 `/`（首页）
  - `ledger` 流水台账 `/ledger`
  - `categories` 类别表 `/ledger-categories`
  - `artifacts` 交付物回放 `/artifacts`
  - `project-config` 项目配置 `/projects`（`hidden: true`，`match: 'prefix'`）

## 行为条款
- 流水强制挂项目；类别仅登记，统计读时实时聚合，不另做自动备份。
- 项目表是唯一主表口径：项目只留名称、标识、简介等基础信息；生命周期子表挂 projectId。
- 跨设备接续必须登记仓库地址等真实所需信息，不塞技术栈、启动方式等无业务价值内容。

## 限制
- 导航不变量（R14）：树内最多三级；`project-config` 为隐藏页，不进导航树。

## 不支持
- 不在本模块管理服务实例与凭据（归 manage/services 与 manage/system）。

## 门禁
- `modules`（目录发现 / id=目录名 / 禁手写 pages 与 id / 导航不变量）。
