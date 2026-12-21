# 模块契约 · help（帮助文档）

状态：演进中
一句话：驾驶舱的帮助与上手文档面，按「作用域 → 方面」组织的结构化内容页。

## 接口面（module.ts 声明事实）
- `id: 'help'`（= 目录名）· 分区 `business/` · `order: 20` · icon `info` · `navDefaultOpen: true`
- 作用域页面：`pages/architecture/`（地基架构手册，`/help/architecture`）、`pages/development/`（项目开发手册，`/help/development`）、`pages/operations/`（操作指南与排障，`/help/operations`）；均为 `match: 'prefix'`，子项为归属本作用域的编号方面叶子。
- 兼容页面：`pages/legacy/`（`hidden: true`，path `/help`，`match: 'prefix'`），只负责把旧地址 `/help/<atomId>` 按原子所属作用域重定向到 `/help/<scope>/<atomId>`，不进入侧栏。

## 行为条款
- 作用域固定为 `architecture / development / operations` 三选一，定义只在 `projects/cockpit/shared/domain/help-scopes.ts`；主题原子带 scope，叶子继承所属主题，建叶/移动时由领域服务校验同步。
- 页面子项用编号方面（`NN 标题`）呈现，属合法的"页面 › 页面子项"第三级，不冒充分组。
- 内容只讲怎么用与怎么找，不复制规则.md 正文（单一真相源，只引用）。
- 每个架构方面页在正文外显示「本方面检查」：门禁映射只在代码 `projects/cockpit/shared/domain/help-checks.ts` 维护，最近一次门禁状态由 `npm run help:verify` 写入存储供只读展示。
- 公开 `help` / `help.atoms` 同时返回 `scopes`（三本手册的顺序、标题与用途）和带 `scope` 的原子；页面与 AI 共用同一棵树。
- 代码种子 `defaultHelpAtoms` 是默认内容的单一真相源；数据库只放增量（覆盖默认条目、自建文档、默认条目删除墓碑），读取时 `mergeHelpAtoms` 合并；与默认一致的覆盖行自动移除。`npm run help:sync` 校验冗余整份副本，`--apply` 只清理冗余行与旧种子清单，不覆盖真实覆盖/自建/墓碑。

## 限制
- 树深三级封顶（模块 › 作用域页面 › 方面）。
- 旧 `/help/<atomId>` 仅做兼容重定向，新链接一律带作用域。

## 不支持
- 不承载交互工具与动作；不做全文检索（走浏览器内查找）；不按具体项目复制文档副本（项目只经公开 API 读取）。

## 门禁
- `modules`（导航不变量 / 加载器齐全）。
