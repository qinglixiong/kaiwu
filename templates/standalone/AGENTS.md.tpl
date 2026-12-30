# AGENTS.md · {{id}}（{{title}}）

> 独立产品仓库的唯一 AI 入口。先遵循本文件；本仓库没有父级 Kaiwu `AGENTS.md`。若任务涉及平台能力来源或升级，按明确来源读取平台仓库中的对应契约与规则，但不得把平台私有源码作为产品运行依赖。

## 产品权威入口（按需使用）

- 主题权威登记表：`authority-registry.json`（唯一机读源）；同一主题只有一份现行 accepted 文档，规则见 `deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/README.md`。
- 需要定位架构 owner 时运行（只读）：`node deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/tools/control-plane.ts --task "<任务描述>"`；校验登记表：`node deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/tools/control-plane.ts --check`。
- 方向变化：改主题 owner 文档并在 `authority-registry.json` 更新登记，不新开并列的「总体架构」；不新建任务卡或交付报告文件，过程由提交信息与 PR 描述承接。

## 先读项目语义（不要按目录名猜）

1. `kaiwu.project.json`（`kaiwu.project/1`）：唯一机读项目声明——`projectId`、`kind`、`modules`（模块职责/入口/公开接口）、`locations`（源码/测试/生成物/指令路径）、`sourcePolicy`、`profileRefs`/`targetRefs`（运行目标）、`projectContracts`、`capabilityRefs`/`assetRefs`（能力与副本）、`commands`（构建/测试/检查/启动）、`environment`、`instructionRefs`、`metadata`（成熟度/消费侧/部署档位/上下文位置）。所有路径与命令以它为准。
2. `project-context.json`（`kaiwu.project-context/1`）：区分用户明确要求、用户偏好、参考示例、AI 建议、已批准决策、未知、假设、任务、验收与证据。**AI 建议与假设不是已批准决策；批准后改为 `approved-decision` 并记录 `approvedBy`。**
3. `assets/`：平台能力的复制副本，自带 `.provenance.json` 与契约面；升级走平台 CLI 显式同步，不手工改副本或覆盖来源。

## 项目定位

- 一句话：{{title}}，可从独立 checkout 安装、类型检查、构建、测试和启动的独立产品。
- 不做什么：不依赖 Kaiwu 平台私有源码、workspace 相对路径或根统一启动器；不把尚未确认的 AI 建议当作已批准需求。

## 开工

非平凡任务开工先产出三样，写不出说明需求还没成形，先澄清再动手：

- **复述**：一句话讲清要解决什么、最小改动多大。
- **完工定义**：什么状态算做完，必须可观察、可判真假，不能是「做好了」。
- **验收例子**：2~3 个具体例子，例子过不了不算做完。

需求模糊（「大概 / 好像 / 你看着办」）、一句话能读出两个意思、涉及没做过的领域，或用户说「不对劲 / 没效果」时，先把分叉和不确定点列出来问清，不直接改代码。能靠试做定的选择先做最小原型、按观察给推荐；定不了的产品取舍留给用户。

## 推演与决策

- 产品方向、功能设计、数据与架构类讨论先推演再决定是否施工：用户与场景 → 价值与取舍 → 体验与交互状态 → 数据与业务规则 → 实施方案与依赖 → 风险、成本与回退。没有要求写代码，不等于可以浅答。
- 技术选型、现状调查与架构裁决由 AI 完成并给默认推荐与退出成本，不把框架、数据库、架构选项丢回用户。
- 只有业务取舍、成本或风险边界、不可逆与对外可见变更才请用户决定；一次一问，附推荐方案与影响。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 安装 | `npm install` | 安装锁定的开发工具链 |
| 类型检查 | `npm run typecheck` | TypeScript strict typecheck |
| 构建 | `npm run build` | 生成本地可运行 ESM 产物 |
| 检查 | `npm run check` | 先调用 deps/tooling 内的 project-gate 校验声明、语义路径、安全、能力副本与项目上下文，再校验控制面登记表 `authority-registry.json` |
| 测试 | `npm test` | 契约与 HTTP 测试 |
| 验收运行 | `npm run acceptance` | 跑构建/检查/测试，把结论写回 `project-context.json` 的 `acceptance` 与 `evidence`（唯一允许改变验收状态的入口） |
| 启动 | `npm start` | 独立 HTTP 服务 |

首次安装运行 `npm install` 并提交生成的 `package-lock.json`；之后使用 `npm ci`。项目内第一方手写源码统一 TypeScript + ESM；Node 原生 type stripping 不等于类型检查，改到类型签名、公开接口或契约时运行 `npm run typecheck`。

## 模块边界

- 以 `kaiwu.project.json` 的 `modules`、`projectContracts`、`locations` 为准，不按旧固定目录名猜结构。
- 跨模块通过声明的公开入口/契约，不引用私有路径。
- 业务规则、校验、权限与状态机属于产品；平台能力只提供通用 UI、存储适配器、门禁与契约工具。
- 用户没确认的业务目标、功能取舍写在 `project-context.json` 的 `unknown` 或 `ai-suggestion`，不得升级为 `approved-decision`。

## 验证与交付

- 命令按改动风险面选择，不设「交付前必须跑全部」的门禁：改行为跑受影响的最小 `npm test`；改类型、接口或契约跑 `npm run typecheck` 或 `npm run check`；可运行性变化在干净环境 `npm start` 冒烟；只改文案、样式、注释时不必跑命令。
- 首次接入（生成骨架后的第一次交付）一次性跑通 `npm install` → `npm run typecheck` → `npm run build` → `npm test` → `npm run check`，作为脚手架可用性基线；之后按需调用，不再逐次重跑。
- 报告实际执行过的命令与退出码、未测范围、风险与回滚；未运行的测试不得报告通过。
- **验收状态只由运行产生**：`npm run acceptance` 把结论写回 `project-context.json`。测试名里带验收条目 id（如 `acc-runs`）即该条目的断言；没有对应断言的条目不会变绿，不要手工把 `status` 改成 `passed`，也不要凭「代码写完了」宣布验收通过。删掉功能时对应用例必须变红。