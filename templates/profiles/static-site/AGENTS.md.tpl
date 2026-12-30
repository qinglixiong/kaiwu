# AGENTS.md · {{id}}（{{title}}）

> 独立产品仓库的唯一 AI 入口。本仓库没有父级 Kaiwu `AGENTS.md`；平台规则只在需要读取能力来源与契约时参考，不作为运行依赖。

## 产品权威入口（按需使用）

- 主题权威登记表：`authority-registry.json`（唯一机读源）；同一主题只有一份现行 accepted 文档，规则见 `deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/README.md`。
- 需要定位架构 owner 时运行（只读）：`node deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/tools/control-plane.ts --task "<任务描述>"`；校验登记表：`node deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/tools/control-plane.ts --check`。
- 方向变化：改主题 owner 文档并在 `authority-registry.json` 更新登记，不新开并列的「总体架构」；不新建任务卡或交付报告文件，过程由提交信息与 PR 描述承接。

## 先读项目语义（不要按目录名猜）

1. `kaiwu.project.json`（`kaiwu.project/1`）：唯一机读项目声明——`projectId`、`kind`、`modules`（模块职责/入口/公开接口）、`locations`（源码/测试/生成物/指令路径）、`sourcePolicy`、`profileRefs`/`targetRefs`（运行目标）、`projectContracts`、`capabilityRefs`/`assetRefs`（能力与副本）、`commands`（构建/测试/检查/启动）、`environment`、`instructionRefs`、`metadata`（成熟度/消费侧/部署档位/上下文位置）。所有路径与命令以它为准。
2. `project-context.json`（`kaiwu.project-context/1`）：区分用户明确要求、用户偏好、参考示例、AI 建议、已批准决策、未知、假设、任务、验收与证据。AI 建议与假设不是已批准决策；用户确认后改为 `approved-decision` 并记录 `approvedBy`。
3. `deps/`：平台运行时与资产依赖（按 `kaiwu.platform-deps.json` 声明，版本锁定在 `kaiwu.deps.lock.json`，带 `entry/` 稳定入口）；升级走平台依赖同步，不手工改依赖内容。
4. 前端页面只消费资产公开入口与 React 19 官方薄绑定；`react` / `react-dom` / `esbuild` 仅作开发依赖，客户端入口由 esbuild 打包，产物运行时零第三方依赖。

## 项目类型

本项目由 `{{kind}}` profile 生成。profile 只是可运行起点，不是业务边界；后续模块、目录与契约以 `kaiwu.project.json` 的语义映射为准，不强制固定目录名。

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

## 命令与验证

命令以 `kaiwu.project.json` 的 `commands` 为准。按改动风险面选证据，不设「交付前必须跑全部」的门禁：

- 改行为：跑受影响的最小 `npm test`；
- 改类型、接口、契约或项目声明：跑 `npm run check`（含 deps/tooling 内 project-gate 对声明、语义路径、命令安全、能力副本与项目上下文的校验，以及控制面 `authority-registry.json` 与主题 owner 文档校验）；
- 可运行性变化（入口、构建产物、启动参数）：在干净环境 `npm run build` 或 `npm start` 冒烟，生成物不手改；
- 只改文案、样式、注释、链接：不必跑命令。

首次接入（生成骨架后的第一次交付）一次性跑通 `npm run build`、`npm test`、`npm run check`（声明了 `start` 时加启动冒烟）作为脚手架基线；之后按需调用。交付时报告实际执行过的命令与退出码、未测范围、风险与回滚；未运行的测试不得报告通过。

## 边界

- 业务规则、数据模型、校验、权限与状态机属于产品；平台能力只提供通用能力。
- 用户未确认的业务目标与取舍保留为 `unknown` 或 `ai-suggestion`，不得伪装为已批准需求。
- 不依赖 Kaiwu 平台仓库、运行时或在线服务；同步更新 `project-context.json` 的验收与证据。
