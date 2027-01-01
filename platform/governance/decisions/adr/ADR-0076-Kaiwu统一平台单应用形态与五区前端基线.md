# ADR-0076 — Kaiwu 统一平台单应用形态与五区前端基线

- Status: accepted
- Date: 2026-12-27
- Decider: Kaiwu Chief Architect（按用户明确确认的产品方向）
- Scope: Kaiwu 平台产品形态、应用部署边界、统一 Shell、前端资产治理、Studio/工程控制/AI/资产/运营模块关系。
- Supersedes: `Studio-开发者控制台-CLI产品形态与协作设计.md` 中将 Developer Console 定义为独立产品、独立部署单元和独立版本的部分。
- Related: ADR-0071, ADR-0073 (source/runtime policies), ADR-0074, ADR-0075; `Kaiwu统一平台应用与五区前端体系总体架构.md`.

## Context

Kaiwu 的产品形态曾在 Studio 与 Developer Console 之间保留独立部署边界。用户最新明确要求只有一个 Kaiwu 平台、一个应用；Studio、工程控制台、AI 开发、资产中心、部署运营、组织与设置均为平台内部模块。用户同时确认驾驶舱项目的五区布局是平台唯一前端基线，且应统一从布局、令牌到全部前端资产。

仓库已存在 `platform/frontend/shells/implementations/console`，其活动布局区域为 `rail/topbar/tabstrip/content/bottom`；`right-overlay` 是可选浮层。平台前端资产目录已有 tokens、standard-theme、console layout、基础组件、icons 和 view bindings。独立产品仍应按需消费平台资产或自行建设，不因平台自身采用统一 Shell 而强制所有产品使用同一 UI。

## Decision

1. Kaiwu 对用户表现为一个平台、一个应用、一个统一身份入口和一套全局导航。
2. Studio、项目工程控制、AI 开发、资产中心、部署运营、组织权限和设置是同一应用内的模块，不是独立产品，不分别部署。
3. 平台统一采用五区 Console Shell：`rail`、`topbar`、`tabstrip`、`content`、`bottom`。右侧详情面板是可选 overlay slot，不构成第六个常驻区域。
4. 平台前端资产的唯一治理源为 `platform/frontend/**`。驾驶舱仓库是来源样板和回归参照，不是平台运行时依赖，不允许形成双重 token/layout/component 事实源。
5. Local、Hosted、Hybrid 是同一应用的运行模式，使用相同 Use Cases 和模块契约，通过宿主 Adapter 装配。
6. 首阶段采用模块化单体；只有出现明确扩缩容、隔离或团队自治需求时才评估服务拆分。
7. Workspace、Project、Runtime Location 解耦；Hosted 访问本地项目采用 Remote Runtime Node 主动出站连接和结构化任务协议，不开放任意 SSH/shell。
8. 本决策不要求所有独立产品使用 Kaiwu Shell 或前端资产；项目自治和按需消费原则继续有效。

## Consequences

- 旧独立 Developer Console 方案不再作为新产品部署边界；其有价值的工程管理能力应迁入统一 Kaiwu 应用模块。
- 需要统一路由、导航、认证上下文、模块注册、任务事件、通知、错误处理和权限策略。
- 需要审计现有控制台独立仓库/原型，区分可复用领域逻辑、UI 资产和不再需要的部署边界；不得未经用户授权删除仓库或数据。
- 需要将 cockpit 来源资产与平台活动资产逐项对账，唯一事实落在 platform/frontend。
- 不改变独立 Project 仓库、Workspace Manifest、CLI、项目数据自治及 TypeScript/runtime-neutral 原则。

## Acceptance

- 所有平台模块从同一应用入口进入，并共用五区 Shell。
- 不存在需要用户分别登录/部署的 Studio 与 Developer Console。
- 主题切换不改变 Shell 几何；模块页面不复制全局导航/状态栏。
- 资产唯一源、版本、来源、公开契约和测试可追踪。
- Local/Hosted/Hybrid 的功能差异由 Adapter/capability state 表达，不维护三套 UI。
- 相关旧文档与索引完成冲突标注，不静默改写历史决策。
