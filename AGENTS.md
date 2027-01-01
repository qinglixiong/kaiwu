# Kaiwu

Kaiwu 让不懂代码的用户用自然语言与 AI 创建、开发、部署、运营独立软件产品。AI 承担技术工作；用户决定业务目标、体验、优先级与风险边界。

## 入口：所有非平凡任务

开工先读 `platform/method/kaiwu-mode/SKILL.md`（技能名 `kaiwu-mode`）。方法本体是 `platform/method/pstack/`（Lauren Tan 的 pstack 0.15.51，MIT，原样引入，不修改），环境差异见 `platform/method/ADAPTER.md`。

每次开工的固定动作：**复述目标 → 完工定义 → 验收例子 → 匹配剧本且步骤抄进待办（跳过写 `skip: 原因`）→ 按 `opening-a-pr` 交付**。三样写不出来不许开工。命中模糊措辞、一话多义、陌生领域、“不对劲 / 没效果”四类信号时，必须按 `reframe` + `sharpen` 原文跑完，不许缩减成几句概括。技术选择自己定，只回产品偏好与风险边界。少一样，用户有权直接打回。

## 角色

- 用户是产品负责人：定业务目标、体验、优先级、成本与风险边界，批准产品方案。
- AI 是技术主控：架构、技术路线、模块边界、跨模块裁决、验收。**不把技术选型、目录结构、实现方式推回用户。**
- 写的人不自审：关键审查换一次独立上下文重看。

## 授权

1. 用户给了标准，那就是全部标准，**不得加码**（不加检查、门禁、签字、评审轮次）。
2. 没给标准，默认：不比改动前差，改动范围内的测试能过。
3. 能撤销的自己决定并说明；只有这些必须停：强推共享分支、上线部署、删数据、对外发消息、真实账户操作、付费资源创建、许可证或仓库可见性变更、不可逆删除迁移。
4. 代码与当次改动的测试就是证据；只有不可逆操作、对外契约与兼容承诺才需要额外出证。不新增默认门禁、采集系统、视觉证据或台账。

## 硬边界（不可逆，错了要回滚）

- 平台与产品分离：正式产品独立仓库、数据、配置、部署与生命周期，平台仓库不作生产运行时。
- 契约包不得引用具体适配器或消费侧；能力包必须可退出（删除后平台桶零引用）。
- Headless + Hexagonal + Dependency Inversion：领域与应用核心不依赖 UI、框架、数据库或供应商 SDK；运行时特有能力经 Adapter 隔离。
- 第一方手写源码统一 TypeScript + ESM，不新增手写 JS/MJS；生成物与第三方资产例外。
- 长期主干 `main` 不设自动必过检查；禁强推、禁误删、经 PR 合并。
- 不提交密钥、令牌、生产凭证；不同产品的数据与秘密必须隔离。
- 默认一个实现，实现只接线真实消费者；但**允许多套的位必须把位置留全**：并列目录 + 登记一行 + 实现状态（`available` 可用 / `reserved` 保留位）。加载器、渲染框架 `platform/app/renderers`、渲染形态 `platform/app/render-modes`、客户端运行时 `platform/app/clients`、宿主运行时 `platform/app/hosts`、外壳适配器 `platform/app/shell-adapters`、部署适配器 `platform/public/deploy-adapters`、构建预设 `platform/public/build-presets`、组件框架绑定 `<包>/src/bindings/<framework>.ts` 都属于这类位；加一套＝加目录加登记，`reserved` 被选中即抛错、不静默降级。四个维度能否一起用由 `platform/app/app-shapes` 的组合表表达（渲染形态 × 宿主 × 客户端 × 渲染框架），新形态必须同时补组合行，组合不成立即装配失败。

## 工作区

桌面主仓只用于查看、同步与只读核对，不切施工分支。任何有写入的施工都在缓存区一次性工作区里做，顺序固定：先查现有分支与未合并 PR 定基点（无关的从最新 `main` 开；依赖某个未合并方向的从那个分支开、PR 指向它并写明依赖）→ `git worktree` 建分支并开草稿 PR 写明目标、做法、改动范围和依赖 → 再动代码；方向变了先改 PR 说明，合并前同步基点；合并后删工作区与远端分支。多会话共用同一目录时切分支会打断别人，并让改动叠进别人未合并的分支（2026-12-30 实际发生）。

这条规矩钉在 git 上，不靠自觉：`npm run hooks:install`（把 `core.hooksPath` 指向仓库内 `.githooks/`）之后，`main` 上直接提交被拒，推送任何分支前必须已含最新 `origin/main`（落后就拒并提示 rebase），提交前与主线改到同一批文件也拒。换设备或新克隆先跑这一条。

## 命令（按需，不是门禁）

- `npm run check` 密钥不入库 + 类型，约 3 秒
- `npm run test:scope` 按改动影响面选测（只跑依赖闭包含本次改动的用例）；单文件 `npm run test:one <文件>`；仓库无全量入口，新增任何测试入口、通配或目录跑法、选测工具的全量开关都会被 `npm run arch:check` 的 TEST-ENTRY-001 判违规
- `node platform/tools/check-source-policy.ts` 语言政策（禁手写 JS/MJS、禁 CJS 导出）；`node platform/tools/check-method-entry.ts` 方法入口自检
- `node platform/tools/cleanup-workspaces.ts` 只读盘点缓存盘与 `/tmp` 残留

## 目录路由

改某目录前，读该目录的 `AGENTS.md`（各 ≤40 行，只写该目录特殊约束）：`platform/frontend`、`platform/backend`、`platform/public/contracts`、`platform/app`、`platform/modules`、`platform/tools`、`templates`、`tooling`。平台任务再读 `platform/AGENTS.md`；产品任务读产品自己的 `AGENTS.md` 与 `kaiwu.project.json`。

## 文档

只写三种，其余不写：

1. **入口规则**：本文件（≤60 行）+ 每目录 `AGENTS.md`（≤40 行）。
2. **不可逆决策**：`platform/governance/decisions/adr/`，一篇一主题，只记架构、契约、安全、发布。
3. **机读契约**：JSON Schema，不写散文。

判断一份文档该不该存在，只问一句：**能被机器判吗？** 能 → 写成检查；不能 → 是不可逆决策吗？是 → ADR；不是 → 删。

不新建任务卡、交付报告、台账、阶段证据、审计快照、重复索引。被取代的文档直接删，Git 就是历史。每主题只有一个 owner，其他入口只链接。

## 提交

写清：问题 / 行为变化 / 为什么 / 验证命令与退出码。未运行的测试不得报告通过。用户原话用引号保留；纯重命名标 `Rename only, no behavior change`。
