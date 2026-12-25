# ADR-0034 · 主干整合：main（S32–S39）× Wave3 业务装配套（S26–S31/S36）

- 状态：superseded
- 日期：2026-12-21
- deciders：用户（明确要求完美解决、不留过渡例外）＋治理 AI（整合执行）
- next_review_due：2027-03-21
- 关联：ADR-0017（main 壳槽位契约与页面模型标准）、ADR-0004～ADR-0016（main 线，编号保留）；本分支 ADR-0026～ADR-0033


> **状态更新（2026-12-26，superseded by ADR-0071）**：本 ADR 记录的是历史分支整合与将 7 个标准项目收编到平台仓库的决策。后者与当前“每个商业产品独立 Git 仓库、platform/projects 仅保留参考样板”的目标冲突，不再生效。历史代码和行为测试可保留为参考，不授权按本文恢复旧项目边界或强制零过渡例外。

---

## 背景

`main` 已演进至 S39（统一装配、项目层规范、驾驶舱壳/内化方法、J10 单页视图增强、S35 驾驶舱 21 页复刻与多标签、S36 行业标准默认对标、S37 壳槽位契约与页面模型标准、S38 C05 壳改造端口与适配器、S39 驾驶舱页面迁到页面模型），`wave2/j10-publish` 承载 S26–S31 业务装配套与 S36 整目录发布链路；两条线共同祖先 `3085e93`，重叠 16 个文件、12 处文本冲突，并存在 ADR 编号碰撞、验收台统一入口静态服务缺口、`example/crud-kit` 与 `R-PROJ-01` 冲突三个非标记冲突。

## 决策

1. **整合方式**：以 `main` 为基线新建 `integration/s36-into-main`，合入 `wave2/j10-publish`；冲突逐项按语义合并，不整侧覆盖：层公开面取并集；规则/门禁/测试同时保留两边条目；`scan.mjs` 合并视图投影、层标准/测试不内嵌与 main 的大源码/absorbed 跳过逻辑；J10 统一走同源壳 + chunks + releaseDigest 整目录发布。
2. **ADR 编号治理**：main 保留 ADR-0004～0017（含 S37 的 ADR-0017）；业务装配套 ADR 重编号为 ADR-0027～ADR-0033，S36 J10 发布链路为 ADR-0026，本次整合为 ADR-0034；门禁、台账、执行卡、README 引用同步，避免 R-CN-23 编号重复。
3. **验收台统一入口**：`projects/console/server.mjs` 从只放行 index 改为白名单放行 `/`、`/chunks/c-*.js`、`/version/status/publish.json`（路径越界 404）；`打开验收台.command` 每次先重建再走 `启动.mjs console`，同时保留 `本地预览.mjs` 供独立应急发布使用。
4. **根 imports 同源**：根 `package.json` 的 `#别名` 与 `platform/package.json` 同步（补 `#b07`、`#i02`），并保留 `#shell-config`。
5. **crud-kit 正式迁入 projects 标准项目（不设过渡例外、不留技术债）**：
   - `example/crud-kit` 全量迁为 `projects/crud-kit`：`project.json`（runtime=standalone、entry `/crud-kit/`）、根 `server.mjs` 导出 `handler(req,res,ctx)` 懒加载业务装配、`modules/business/kit` 页面元信息、`shared/` 放业务声明与薄 HTTP 适配、`assets/` 放静态资源、`tests/` 放全部端到端测试；
   - 项目内引用全部改走 `#别名`；A02 增加公开导出 `INTERACTION_BOOT` 供项目消费交互契约，不再越界读 skeleton 文件；
   - 薄适配改为相对 URL（`./app.css`、`./?resource=`、`./runtime/**`、`./api`）并支持 `boot.apiBase`，使统一入口 `/crud-kit/` 前缀与独立运行均可工作；新增 `tests/mount.test.mjs` 验证统一宿主前缀挂载全链；
   - `shell.config.mjs` 的 `demo` 剖面挂载 `crud-kit`；`检查项目.mjs` 恢复「example/ 不得有可运行 server.mjs」硬规则，`检查业务装配套.mjs` 改查标准项目路径；移除 TD-0011 与规则过渡条款。
6. **门禁更新**：`检查发布链路.mjs` 识别统一启动器 `启动.mjs console` 路径并校验 `projects/console/server.mjs` 的 chunks/version/status/publish 白名单服务；`检查项目.mjs` 保持零例外。

## 考虑过的选项

- **保留 `example/crud-kit` 作为具名过渡例外并登记 TD-0011**：能最快让门禁变绿，但违反 main `R-PROJ-01` 的统一入口/项目边界原则，且遗留可运行示例游离于项目门禁之外；用户明确拒绝过渡例外，弃用。
- **仅改名 `server.mjs` 绕过门禁**：隐藏冲突而非解决，弃用。
- **按 main 或分支整侧覆盖冲突文件**：会丢失 main 的 S32–S35 或业务装配套能力，弃用。
- **统一入口下继续让 crud-kit 使用根绝对路径 `/app.css`、`/api`、`/runtime`**：在 `/crud-kit/` 前缀下 404/串到宿主根，弃用；改为相对路径与 `boot.apiBase`。
- **把 `projects/console/server.mjs` 的文件读取复制到宿主 C05**：项目包装器读取骨架产物已是既有边界（如 console 读 J10 out），改由 console server 白名单放行更小且可测，弃用更大改动。

## 后果

- 正面：main 与业务装配套同一主干可用；7 个标准项目全部纳入统一装配与项目门禁；验收台统一入口、独立预览、整目录发布同口径；无 example 可运行例外、无新增技术债；统一入口下 `/crud-kit/` 的登录、运行时模块、API、静态资源全链有自动化测试。
- 成本/边界：`projects/crud-kit/shared/business-server.mjs` 仍按白名单从 skeleton 读取浏览器运行时模块（与 console 读取 J10 产物同属项目包装层读取骨架产物边界，路径做了 `..` 拒绝与后缀白名单）；后续若宿主统一提供框架静态模块服务（如 `/framework/**`），可迁到宿主统一端点；历史引用已同步为 `projects/crud-kit`，旧 `example/crud-kit` 不再保留。
