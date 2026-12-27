# Kaiwu 统一平台应用与五区前端体系总体架构

> 状态：accepted architecture baseline（用户于 2026-12-27 明确确认统一平台单应用方向；本文件为正式目标架构，实施状态另按源码/契约/测试验收）
> 范围：Kaiwu 平台产品形态、统一应用、五区驾驶舱布局、前端资产体系、Studio/工程控制/AI/资产/运营模块、Local/Hosted/Hybrid 运行模式、身份权限、Workspace/Project/Runtime 数据与协议、建设阶段和验收。
> 事实基线：`qinglixiong/kaiwu` `main` @ `732bdd0ff9a83ed51148423bacd12214db50b0a0`；驾驶舱前端资产来源仓库：`qinglixiong/kaiwu-cockpit` `main` @ `365c1ff5b216a86cbcf7f35bb6cf65ceca7c8912`。
> 文档性质：目标架构与施工总设计，不表示下述目标能力已经实现；实现状态以代码、公开契约、测试、CI 和可运行证据为准。

---

## 0. 执行摘要

**Kaiwu 是一个平台、一个应用、一套统一身份与导航、一套统一前端资产体系。** Studio、项目/工程控制、AI 开发、资产中心、部署运营、组织设置等都是同一个 Kaiwu 应用内的模块，不是彼此独立的产品，不分别部署，不分别建立用户入口。

平台通过一个统一的五区驾驶舱布局承载所有模块。五区不是五个产品模块，也不是业务导航分类，而是全局应用壳的五个稳定区域：

1. `rail`：左侧主导航与工作空间入口；
2. `topbar`：全局上下文、项目/工作区切换、搜索与全局操作；
3. `tabstrip`：当前工作上下文的多视图/多页面标签；
4. `content`：当前模块的主工作内容；
5. `bottom`：全局状态、连接状态、任务/运行提示与辅助状态。

右侧详情面板 `right-overlay` 是可选覆盖层，不是第六个固定主区。小屏时通过同一布局契约转换为抽屉/覆盖结构，不另建移动端产品壳。

驾驶舱项目 `qinglixiong/kaiwu-cockpit` 是五区布局和前端资产的来源样板；平台仓库 `platform/frontend/**` 是 Kaiwu 平台资产治理和消费的正式位置。不得在两个仓库长期维护两套不一致的 token、布局或组件事实。驾驶舱来源资产经核对、迁移、版本化和验证后，以平台前端资产目录为平台正式消费源；驾驶舱仓库保留其独立产品/样板职责，不反向成为平台运行时依赖。

本设计将此前“Studio 内嵌 + 独立可部署 Developer Console”的产品形态修正为统一应用：Studio 和工程控制是同一应用内的不同工作模块。CLI 是人、AI、CI 共用的无 UI 工程操作接口；Runtime 是本地/云端执行位置，不是另一套平台 UI。

---

## 1. 用户目标与产品边界

### 1.1 根本用户假设

最终用户可能完全不懂代码、目录、命令行、框架、数据库和部署。用户通过自然语言、真实界面预览、可视化选项和逐步确认表达目标；Kaiwu 与 AI 承担技术调查、产品建模、架构、实现、测试、集成、部署准备和持续维护。

技术概念只在确实需要用户做业务或风险决策时呈现，并转化为可理解的选项、影响和后果。不得把“选择技术栈”“选择数据库”“配置 Runtime”作为普通用户创建应用的默认前置问题。

### 1.2 一个产品，一个应用

- 产品名称：Kaiwu（开物）。
- 应用数量：一个统一 Kaiwu Platform Application。
- 身份体系：一个用户身份入口；Hosted Mode 使用统一账号与组织权限，Local Mode 可在本机受信任边界内运行，不强制登录。
- 前端壳：一个统一五区 Shell。
- 导航：一个统一导航注册表与权限过滤结果。
- 模块：同一应用内部按领域模块组织。
- 发布：平台整体版本化发布；模块可独立开发和测试，但不独立成为面向用户的产品部署单元。
- 数据：平台控制面数据与项目事实数据分离；模块不得建立彼此冲突的项目、资产或任务事实源。

### 1.3 模块是应用内部边界，不是独立产品

应用内部至少包含：

| 模块 | 主要责任 | 不负责 |
|---|---|---|
| 工作台 | 用户当前工作概览、最近项目、待处理事项、系统状态 | 第二份项目事实 |
| Studio / 创建应用 | 从需求、场景、可视化预览、页面/功能蓝图形成产品定义并创建项目 | 平台账号、多租户、Runtime 调度、工程执行内核 |
| 项目与工程控制 | 项目概览、需求/决策、Git、测试、质量、交付证据 | IDE 全功能代码编辑器、项目事实数据库替代品 |
| AI 开发中心 | AI 会话、任务计划、任务 DAG、Agent 协作、执行状态与审查 | 绕过授权的任意命令执行 |
| 资产中心 | 前端/后端/工具/模板资产发现、预览、兼容、安装、升级、卸载 | 另建资产目录或运行时业务逻辑 |
| 部署与运营 | 环境、部署、运行健康、日志、备份、回滚和成本视图 | 默认强制指定单一云厂商 |
| 组织与权限 | 用户、个人组织、团队、角色、项目授权、审计 | 将前端可见性当成服务端授权 |
| 设置 | 个人偏好、主题、连接、通知、安全设置 | 修改项目事实而无项目级操作 |

以上模块可按依赖与用户任务重新分组，但不得改变“一应用、统一壳、统一身份、模块化边界”的产品原则。

### 1.4 普通用户的主路径

1. 注册/登录（Hosted）或本地直接打开（Local）。
2. 进入统一工作台。
3. 通过“创建应用”进入 Studio；先看真实预览和可视化产品结构，再表达业务目标。
4. AI 形成需求、页面、流程、数据、能力和未知项；用户确认业务体验与重要风险。
5. 创建独立 Project，并关联一个或多个 Workspace。
6. 在同一应用内持续查看项目、与 AI 协作、批准操作、检查结果。
7. 通过统一资产中心复用/升级能力；通过部署运营模块发布和维护。
8. 项目可以导出、迁移、独立构建和运行，不被 Kaiwu 平台仓库锁定。

---

## 2. 五区统一应用壳

### 2.1 五区语义冻结

五区采用驾驶舱现有 Console Layout 的五个正式区域名，避免在平台中重新命名成不同概念：

| 区域 | 结构职责 | 平台级内容 |
|---|---|---|
| `rail` | 全局主导航轨道 | 工作台、创建应用、项目、AI 开发、资产、部署运营、组织、设置等导航入口 |
| `topbar` | 全局上下文与动作栏 | 当前工作区/项目、面包屑或上下文标题、全局搜索、创建/帮助/用户入口 |
| `tabstrip` | 工作上下文标签栏 | 已打开的项目页面、任务、资产详情、预览等可切换视图 |
| `content` | 当前主视图容器 | Studio、项目工程、AI、资产、部署等模块实际页面 |
| `bottom` | 全局状态栏 | Runtime 节点连接、任务执行、同步状态、环境状态、快捷提示 |

五区是结构容器契约，不把模块业务内容写入布局内核。模块只通过 Shell slots、页面路由和视图模型贡献内容。

### 2.2 现有几何基线（来自 cockpit 样板）

当前活动资产 `platform/frontend/layouts/console` 的代码与契约给出以下基线：

| 几何项 | 当前基线 |
|---|---:|
| 主行高度 | 30px |
| rail 默认宽 | 232px |
| rail 收起宽 | 0px（当前语义是整栏隐藏，不是窄图标条） |
| rail 可调范围 | 120–320px |
| 主内容最小宽 | 400px（桌面停靠模式约束） |
| 右侧详情覆盖层默认宽度 | 视口宽度 30%，最大比例 70%，最小 280px |
| 覆盖层边缘留白 | 24px |
| content 内边距 | 12px |
| 小屏抽屉断点 | 768px |
| grid gap / gutter | 2px |

这些是当前代码事实，不代表无需审查即可永远不变。正式实施时需将其集中于布局几何唯一源，通过契约和测试保证 `geometry.ts`、`appearance.json`、CSS 镜像值一致。禁止页面自行复制一套几何常量。

### 2.3 右侧详情面板

`right-overlay` 是 Shell 提供的可选浮层槽位，用于当前内容的详情、属性、AI 上下文、检查结果或辅助信息。它不占据常驻第六列，不得使主内容区在所有页面都被固定挤压。桌面端可浮于内容区右侧；窄屏时覆盖/抽屉展示，具有明确的焦点进入、关闭、返回焦点和 Escape 行为。

### 2.4 响应式与可访问性

- 768px 是当前结构切换基线，正式断点须以实际视口测试验证；不得只把桌面 CSS 缩小。
- 小屏主导航变为抽屉，顶部/标签/底部状态按可用空间收敛，主要任务仍可完成。
- 键盘导航、跳过主内容、焦点可见、弹层焦点陷阱/恢复、语义区域、屏幕阅读器标签为基础契约。
- 尊重 `prefers-reduced-motion`；布局转换不能依赖动画才可理解。
- 高对比度、缩放、长文本、窄屏、触控目标和横向溢出均纳入验收。
- 页面级组件不能绕过 Shell 的导航、焦点和状态管理。

### 2.5 单壳不是单页面

五区 Shell 是整个 Kaiwu 应用的全局结构，不代表所有模块都长得一样。模块可在 content 中组合不同页面模板、表格、画布、预览、对话、时间线和分栏工作区；但不能再创建另一套顶层导航和全局 chrome。

---

## 3. 唯一前端资产体系

### 3.1 资产分层

Kaiwu 平台只有一套第一方前端资产体系，逻辑分层如下：

1. **Design Tokens**：基础刻度、语义角色、组件局部 token。
2. **Themes**：Light/Dark/高对比度/品牌变体；只映射语义 token，不定义布局或业务。
3. **Shells / Layouts**：五区全局应用壳与页面几何；不拥有业务数据。
4. **Components**：无头行为、组件状态、视觉外观与宿主绑定按契约分离。
5. **Patterns / Blocks**：列表、筛选、表单、详情、仪表盘、登录、任务执行、审批等组合交互。
6. **Page Templates**：列表页、详情页、设置页、项目概览、任务详情、资产详情等单页结构。
7. **Product Blueprint**：多页面、导航、布局、主题和功能组合的产品定义；Kaiwu 自身的模块页面蓝图也从此消费统一资产。
8. **Host Bindings / Rendering**：DOM/浏览器等宿主绑定与渲染策略，不复制业务状态机。
9. **Preview / Verification**：真实资产预览、视觉回归、交互、无障碍和性能证据。

逻辑分层不要求一层一个包。实际能力包按职责、消费者和生命周期划分。

### 3.2 唯一源与消费规则

- 平台前端资产的正式治理位置为 `platform/frontend/**`。
- 驾驶舱 `qinglixiong/kaiwu-cockpit` 是来源样板、迁移账本和视觉/功能回归参照，不是平台线上运行时依赖。
- `platform/frontend/**` 中每个可交付资产具有唯一身份、版本、manifest、公开契约、来源、依赖、测试和卸载方式。
- 任何 token、几何值、组件行为或图标不能在页面、模块或主题中复制为第二份权威定义。
- 产品模块只组合资产；如有品牌或项目差异，使用主题、token override、slot、variant、pattern composition 等明确扩展点。
- 资产安装到独立产品后由产品拥有副本；升级必须差异预览、冲突检测、显式应用和升级后验证，不能静默覆盖。
- 平台本身可直接消费平台内资产，但仍通过公开契约，不允许模块绕过公开面读取其它能力包私有文件。

### 3.3 当前 main 资产盘点

根据 `platform/frontend/README.md` 与实际目录，当前已登记活动资产包括：

| 种类 | 当前资产 | 当前边界 |
|---|---|---|
| Tokens | `tokens/design-tokens` | DTCG 基础/语义令牌与引用解析 |
| Theme | `themes/standard-theme` | 标准 SaaS light/dark 主题值 |
| Layout | `layouts/console` | 唯一活动布局；五区几何与状态 |
| Components | `button`、`dialog`、`input`、`select`、`table`、`toast` | 基础控件与部分交互行为 |
| Icons | `icons/svg-icons` | SVG 图标目录与查询 |
| Binding | `bindings/view-bindings` | VNode 到宿主视图的绑定 |

资产存在不等于生产级成熟。当前文档明确指出，统一视觉回归、真实浏览器交互、WCAG 2.2 AA、窄屏和产品级组合验收尚未完成。未取得证据前不得标记 stable 或对用户宣称全面认证。

### 3.4 当前驾驶舱样板事实

`qinglixiong/kaiwu-cockpit` main 当前包含独立的 `assets/design-tokens`、`assets/project-gate`、`assets/table` 和旧版前端入口。其 `assets/design-tokens` README 描述 DTCG 三层令牌；`assets/table` 是独立表格能力；`frontend/index.html` 当前呈现顶部栏 + 左侧导航 + 主内容区的简化两列应用视图。

**重要区分：** cockpit 样板仓库的当前独立站点页面，不等于 Kaiwu 平台五区布局资产。五区布局的正式可执行资产在平台仓库 `platform/frontend/layouts/console`，其来源追溯到历史 Console shell；必须以该资产的代码/契约为几何基线，而不能从当前 cockpit 简化页面推断五区结构。

### 3.5 令牌治理

- L1 primitives：原始颜色、尺寸、间距、字体刻度等。
- L2 semantic：text/bg/border/brand/status/shell 等角色。
- L3 component：组件内部局部值，随组件包维护，不反向污染全局 primitives。
- 页面与模块只消费语义角色；不直接引用 primitives。
- Theme 只填充/覆盖语义角色；Shell 私有几何（如 `--sh-*`）归 Layout 自己维护，不应误塞入通用颜色/间距语义。
- 令牌引用解析必须报告 unresolved/cycle/type mismatch；CSS 生成必须确定性、可重复。
- 颜色状态须有对比度数据；高对比度模式不得只靠颜色表达状态。
- 主题切换不改变组件状态机、路由、业务权限或布局槽位。

### 3.6 组件与模式规则

每个组件至少定义公开 props、状态、事件、键盘行为、ARIA/语义、尺寸、变体、主题 token、宿主范围、错误/禁用/加载状态和测试。Headless 行为与 look 分离；复杂交互以纯状态机/controller 优先。

模式/业务区块比无目标堆积组件更重要。优先补齐真实平台页面所需的组合：导航与工作区切换、列表/筛选/分页、项目详情、任务时间线、审批预览、资产卡片/兼容提示、部署状态、AI 对话与工具调用过程。

### 3.7 禁止

- 不为每个业务模块建立自己的 Design Tokens 或主题系统。
- 不在业务 CSS 中直接写品牌颜色、全局间距或 Shell 几何。
- 不把 Theme、Shell、Layout、Pattern、Page Template 混为一体。
- 不让每个页面临时重写导航、顶部栏、状态栏。
- 不将 cockpit 仓库当作平台运行时依赖。
- 不从 archive 中直接恢复未经迁移/许可证/依赖/质量验证的旧资产。
- 不以“有组件代码”替代真实预览与体验验收。

---

## 4. 统一应用内部架构

### 4.1 推荐形态：模块化单体

第一阶段采用**模块化单体（Modular Monolith）**：一个应用部署单元、一个全局 Shell、一个路由/导航系统、一个统一认证入口、清晰模块边界和可独立测试的领域模块。当前没有必要微服务化，也不允许因模块名不同就拆成独立产品。

每个模块按需拥有：
- `domain/`：领域规则与不变量；
- `application/`：用例、命令、查询、授权检查编排；
- `ports/`：外部能力抽象；
- `adapters/`：数据库、文件、消息、外部 API、Runtime 等实现；
- `ui/`：模块页面、视图模型、模块内组件组合；
- `contracts/`：只有存在真实跨模块/外部边界时才建立公开契约。

目录结构按职责自适应，遵循 ADR-0075，不强制每个模块复制固定目录。UI 不直接读写其它模块私有存储；跨模块通过公开应用服务、事件或查询契约。

### 4.2 核心技术约束

- TypeScript-first、ESM-first、Contract-first。
- Headless + Hexagonal + Dependency Inversion。
- 业务核心不依赖浏览器框架、Node API、数据库 SDK、云厂商 SDK。
- Node 可用于 CLI、构建和本地开发宿主；不是生成项目的强制生产运行时。
- 浏览器 UI 使用平台已验证的宿主绑定；框架选择须服从现有契约，不为某一框架把领域逻辑搬进 UI。
- 模块化单体先建立领域边界、依赖方向、装配根和测试；只有独立扩缩容/隔离/团队自治/故障域等真实理由出现时才考虑服务拆分。

### 4.3 统一导航与路由

导航定义一个唯一注册表，模块以声明方式贡献 route/nav item。每项至少包括稳定 ID、所属模块、route、label key、icon ID、required permission、placement、排序和状态。运行时根据用户、组织、项目权限过滤。

- 导航项不等于五区；导航项显示在 rail，当前上下文/动作在 topbar，已打开视图在 tabstrip，页面内容在 content，系统状态在 bottom。
- 深链、刷新、前进/后退、标签关闭和上下文切换必须有确定语义。
- 用户无权限时服务端拒绝数据/操作；前端隐藏或禁用只是体验反馈。
- tabstrip 状态可持久化为用户工作区偏好，但不能作为业务事实。

---

## 5. Local / Hosted / Hybrid 三种运行模式

三种模式共享一个应用代码和领域核心，差别只在宿主装配、身份策略、数据位置和 Runtime 连接方式。

### 5.1 Local Mode

- 用户克隆 Kaiwu 平台仓库，在本地启动同一个 Kaiwu 应用。
- 可在本机受信任范围内运行，不要求创建云端账号。
- 直接连接用户授权的本地 Workspace、Project、Git、文件系统和本地 Runtime。
- 平台模块与本地项目交互通过同一公开 Port/Use Case，不让 UI 直接访问任意文件路径。
- 本地数据默认保存在本地；可导出，不默认上传源码或秘密。

### 5.2 Hosted Mode

- 用户访问官方托管的同一个 Kaiwu 应用，注册/登录后使用统一工作台和所有已授权模块。
- 可创建云端 Workspace / Project，使用云端 Runtime。
- 用户也可以连接自己的电脑或服务器，让云端应用管理和展示这些本地项目。
- 云端保存身份、组织、授权、项目索引、节点、任务、事件和证据引用；项目源码默认不完整上传。
- Hosted 不是第二个产品；它是同一个应用在托管宿主中的部署配置。

### 5.3 Hybrid Mode

- 用户从 Hosted Kaiwu 登录并操作统一 UI。
- 用户本地安装 Remote Runtime Node，主动向云端建立加密出站连接。
- 云端通过节点授权的结构化任务协议派发任务；本地节点只在授权 Workspace/Project/目录范围内执行。
- 本地节点回传状态、日志摘要、测试结果和证据引用。
- 不要求用户开放入站端口，不使用云端任意 SSH 进入用户机器。
- 用户断开节点后，云端仍可展示最后已知索引与状态，但必须清楚标记离线/过期，不能伪装实时访问成功。

### 5.4 模式切换原则

Local/Hosted/Hybrid 不是三个应用或三个不同功能产品。所有模块调用相同 Use Case；通过 Adapter 装配本地或云端服务。某能力在特定模式不可用时，返回机器可读 capability state（provided/degraded/unsupported）和用户可理解解释，不静默假装成功。

---

## 6. Workspace / Project / Runtime 数据模型

### 6.1 三个对象独立

- **Workspace**：用户/团队组织项目和协作的容器。
- **Project**：独立自治的软件产品，拥有身份、Manifest、源码、决策、Git、构建、测试和生命周期。
- **Runtime Location / Node**：项目在某个执行环境中的可访问 checkout 或执行节点。

Project 不绑定唯一 Workspace，也不绑定唯一 Runtime。一个 Project 可以被多个 Workspace 引用，也可在云端和本地拥有多个 checkout/location。

### 6.2 可见关系与事实源

建议用户可见模型：

`User → Organization → Workspace → Project reference`

每个用户默认拥有个人 Organization；团队 Organization 可邀请成员。底层保持 Project 身份独立，Workspace 与 Project 用多对多关系表达。

项目事实源：
- 项目根 `kaiwu.project.json`：项目身份与工程声明；
- 项目上下文/决策文件：产品目标、需求、已批准决策和历史；
- 项目源码与独立 Git：实现事实；
- 测试、构建、CI 与执行证据：验证事实。

工作区事实源：
- `kaiwu.workspace.json`：可提交的工作区成员定义；
- `.kaiwu/workspace.local.json`：仅本机 checkout 路径/位置 overlay，不上传绝对路径；
- 多工作区可引用同一 Project。

云端索引只是可重建投影，不取代项目/工作区文件事实。账号停用或平台不可用不能阻止用户导出自己的项目。

### 6.3 建议核心实体

| 实体 | 关键字段 | 说明 |
|---|---|---|
| User | id, status, createdAt | 全局身份 |
| Organization | id, type(personal/team), name | 个人或团队组织 |
| Membership | organizationId, userId, role, status | 组织成员关系 |
| Workspace | id, organizationId, name, manifestRef | 工作区元数据 |
| Project | id, ownerOrganizationId, manifestVersion, name, status | 独立项目索引 |
| WorkspaceProject | workspaceId, projectId, relation, addedAt | 多对多引用 |
| RuntimeNode | id, ownerUserId, status, capabilities, protocolVersion, lastSeenAt | 本地/远端节点 |
| ProjectLocation | id, projectId, nodeId, workspaceId?, locatorKind, locatorRef, status | 某节点上的 checkout/位置引用；云端不默认存绝对路径 |
| Task | id, projectId, workspaceId?, requestedBy, assignedNodeId?, type, status, idempotencyKey, leaseExpiresAt | 结构化任务 |
| TaskEvent | id, taskId, sequence, type, payloadRef, occurredAt | 可审计任务事件 |
| Evidence | id, projectId, taskId?, kind, digest, uri/ref, createdAt | 执行/验证证据引用 |
| AssetInstall | id, projectId, capabilityId, version, provenanceRef, installedAt | 产品消费资产记录 |
| AuditEvent | id, actor, action, resource, scope, decision, timestamp | 安全与授权审计 |

这些是目标逻辑模型，不要求一次性创建单一巨型数据库 Schema。每个实体由唯一领域 owner 管理，跨模块使用 ID 和契约引用。

---

## 7. Remote Runtime Protocol

### 7.1 连接模型

节点由用户主动安装和授权，主动建立 TLS 加密出站连接；云端不接收任意入站 shell 或 SSH。节点凭证短期化、可轮换、可撤销，并绑定 user/org/node 与授权范围。

### 7.2 消息信封

每条协议消息至少包含：

```ts
interface RuntimeMessage<TType extends string, TPayload> {
  protocolVersion: string;
  messageId: string;
  correlationId: string;
  nodeId: string;
  organizationId: string;
  projectId?: string;
  timestamp: string;
  type: TType;
  payload: TPayload;
}
```

传输可采用 WebSocket 或其他双向流适配器，但业务语义不得绑定传输协议。消息需有大小上限、schema 校验、签名/认证上下文、重放保护和审计关联 ID。

### 7.3 消息类别

- 节点注册/重新认证/撤销；
- 心跳与节点能力快照；
- Workspace/Project 发现快照与增量变化；
- Task offer / accept / progress / completed / failed / cancelled / lease-expired；
- 日志摘要、测试结果、构建产物引用与 Evidence 发布；
- 连接关闭、凭证轮换、权限变更和协议升级协商。

### 7.4 任务状态机

`queued → offered → accepted → running → (completed | failed | cancelled)`

补充状态：`rejected`、`expired`、`cancel-requested`。每个任务有租约和心跳续期；超时后可重新分配，但必须使用幂等键保护副作用。终态不可被普通 progress 覆盖；重复消息按 messageId/sequence 去重。

### 7.5 任务授权

任务类型必须结构化，例如 `project.test`、`project.build`、`project.inspect`、`project.apply-patch`，而不是任意 shell 字符串。授权声明限定：
- organization / project / workspace scope；
- 可访问目录与读写能力；
- 允许的任务类型；
- 网络访问策略；
- 运行时/资源预算；
- 是否需要用户审批；
- 授权有效期与撤销状态。

AI 代码修改需先产生变更预览/差异、影响范围与验证计划；高风险操作由用户批准后执行。节点执行记录必须可追溯、可停止、可审查。

---

## 8. 身份、权限与安全

- Hosted 使用统一身份认证；Local 默认本地信任边界，不强制云端账号。
- 个人 Organization 自动创建；团队、角色、项目权限由服务端判定。
- 采用 RBAC 基础角色 + 资源范围/属性约束；授权对象是具体资源与动作，不只是导航入口。
- 访问项目文件、运行任务、安装资产、部署和删除等操作分别授权。
- Remote Node 只能访问明确授权的工作区/项目；权限撤销必须尽快传播，节点离线时云端不得继续向其下发任务。
- 凭证不写入 Project 源码或 Workspace 共享 Manifest；使用 OS 安全存储或托管 Secret Adapter。
- 项目源码默认不上传；同步采取分层、最小化、用户可见授权。
- 所有敏感操作具备 dry-run/preview、审批、审计、幂等和恢复路径。
- 前端隐藏按钮不构成安全边界；服务端和 Runtime 再次验证权限。
- 多租户隔离覆盖数据库查询、对象存储、缓存、任务队列、日志、证据、搜索索引和导出路径。

---

## 9. 数据同步策略

不在第一阶段实现任意双向文件同步。

1. **阶段 A：元数据索引**。Project/Workspace Manifest 摘要、名称、状态、Git branch/head、Runtime Location 的不透明引用和更新时间。
2. **阶段 B：任务与证据**。任务状态、日志摘要、测试/构建结果、Evidence URI/digest。
3. **阶段 C：按需源码访问**。优先 Git Adapter；文件级同步必须有明确范围、权限、冲突策略、内容寻址与审计。
4. **阶段 D：协作增强**。只有真实需求出现后才考虑双向实时同步、远程文件系统或共享编辑。

同步失败时保留最后已知快照并标记 stale/offline；不能覆盖更新的本地事实，不把云端索引当作源码真相。

---

## 10. 统一平台 API 与模块交互

- UI 只调用模块应用服务/查询服务，不直接访问数据库、文件系统、SSH 或供应商 SDK。
- 每个跨模块操作通过明确的应用服务接口、事件或公共 Schema。
- 模块内部可使用私有模型；跨模块不得 import 私有路径。
- Runtime Protocol、CLI、HTTP API、UI 与 Agent 都是相同 Use Case 的不同入口适配器。
- API 请求具备身份、组织、资源 scope、幂等键、关联 ID、错误码和审计策略。
- 长任务采用 Task + TaskEvent，UI 订阅事件/轮询状态；不能让浏览器请求长时间挂起充当任务队列。
- 平台自身数据使用可替换持久化 Port；初期可采用简单关系数据库，但领域模型不依赖某个供应商。

---

## 11. 代码与仓库归属

### 11.1 平台仓库

`qinglixiong/kaiwu` 负责：
- 统一 Kaiwu 应用的核心模块；
- 前端能力资产及公开契约；
- Local/Hosted 宿主装配；
- Remote Runtime 协议与节点服务；
- CLI、模板、生成器、能力目录；
- 平台控制面数据模型、身份权限适配器；
- 架构、ADR、任务 DAG、验收标准。

### 11.2 驾驶舱仓库

`qinglixiong/kaiwu-cockpit` 负责：
- 驾驶舱项目自身的样板/独立产品代码；
- 来源资产与历史迁移凭证；
- 可运行参考页面、测试和产品级验证；
- 对平台资产的兼容性回归样例（通过复制/版本引用，不通过平台源码路径运行）。

它不是 Kaiwu 平台应用的第二个入口、第二套壳或线上服务依赖。

### 11.3 建议平台目录方向

遵循 ADR-0075 的按职责组织原则，不机械强制固定树。目标职责可表达为：

```text
platform/
  app/                    # 单应用 composition root、HTTP/browser entry
  modules/
    workspace/
    studio/
    projects/
    ai-development/
    assets/
    delivery-operations/
    organization/
    settings/
  frontend/               # 唯一可复用前端资产源
  runtime/
    local/
    hosted/
    remote-node/
    protocol/
  public/
    contracts/
  backend/
    adapters/
  tools/                  # CLI 与工程工具
  governance/
    architecture/
    decisions/
    workflows/
```

此为职责视图，不是要求立即迁目录；先确认现有承载点和消费者，按风险分批归位。禁止仅为符合示意树而搬迁稳定代码。

**三层边界（ADR-0077）：** 第一层平台基础能力（`platform/frontend/**`、`platform/public/**`、`platform/tools/**` 等）与具体业务无关、唯一治理、直接复用；第二层 Kaiwu 统一应用骨架（`platform/app/**`）只负责入口、五区 Shell、导航/路由/标签/Overlay/状态与模块装配，不另造 UI 框架；第三层 Kaiwu 自己的业务模块（`platform/modules/<module>/**`）按产品目标重新建设并挂载到统一骨架。Kaiwu 自身是平台仓库中的第一方应用，但用户通过 Kaiwu 创建的产品仍是独立仓库、独立 Git、独立部署与生命周期，不成为 `platform/modules/` 下的模块，也不依赖平台仓库作为运行时。驾驶舱仓库（`kaiwu-cockpit` / `cockpit` 为不同仓库）只提供应用组织方式与平台资产消费参考，不迁入其业务模块、业务数据模型或局部样式副本。

---

## 12. 架构决策记录（本设计的决策摘要）

| ID | 决策 | 理由 |
|---|---|---|
| UPA-01 | Kaiwu 是一个平台、一个应用；Studio/工程控制/AI/资产/运营是内嵌模块 | 避免用户入口、账号、部署和事实源分裂 |
| UPA-02 | 统一采用驾驶舱五区 Shell：rail/topbar/tabstrip/content/bottom | 已有资产与用户认可的统一体验基线 |
| UPA-03 | right-overlay 是可选覆盖槽位，不是第六个常驻区域 | 维持五区结构，支持上下文辅助 |
| UPA-04 | 平台前端资产唯一治理源为 platform/frontend；cockpit 为来源样板与验证参照 | 防止双重 token/layout/component 事实 |
| UPA-05 | 第一阶段模块化单体，不微服务化 | 降低复杂度，先冻结模块边界和公开契约 |
| UPA-06 | Local/Hosted/Hybrid 共用同一应用和 Use Case，通过 Adapter 装配 | 产品一致，运行位置可替换 |
| UPA-07 | Project、Workspace、Runtime Location 独立；Project 可被多个 Workspace 引用 | 适配多 checkout 和本地/云端并存 |
| UPA-08 | Hosted 到本地节点采用节点主动出站连接与结构化任务协议 | 不暴露用户机器入站端口，不提供任意远程 shell |
| UPA-09 | 第一阶段只同步元数据；后续同步任务证据，再按需访问源码 | 控制隐私、复杂度与冲突风险 |
| UPA-10 | CLI 是 UI/AI/CI 共用的原子工程操作入口，不是第二个产品 | 业务语义和授权规则统一 |

---

## 13. 与现有 accepted 文档的关系与冲突校正

本文件在 2026-12-27 用户明确要求下，进一步冻结“一平台一应用”的产品形态，并校正较早文档中的历史分立表述。

1. `Kaiwu全平台总体体系架构与分阶段建设总蓝图.md` 继续定义平台总体目标和生命周期，本文件细化统一应用与运行模式。
2. `前端产品体验与资产交付架构.md` 继续定义可选、可组合、可自治的通用前端资产体系；本文件规定 **Kaiwu 平台自身** 采用五区 Shell 和唯一前端资产源。独立产品仍可按需消费或自建，不强制所有产品使用 Kaiwu UI。
3. `专项-Kaiwu工作区与独立项目管理架构.md` 继续作为 Workspace/Project/CLI 数据事实与边界权威；本文件补充 Hosted/Hybrid 控制面和 Runtime Location 目标。
4. `Studio-开发者控制台-CLI产品形态与协作设计.md` 中“Developer Console 独立产品/独立部署/独立版本”的描述与本文件新确认的统一应用方向冲突。自本文件起，该文档仅保留 Studio 认知工作流与 CLI 原子操作的有效细节；关于独立 Developer Console 产品形态的段落视为被 UPA-01 取代，后续应在专门清理任务中更新状态和索引，不能再据此新建独立控制台产品。
5. 既有 ADR-0071、ADR-0073、ADR-0074、ADR-0075、ADR-0079 继续有效；本文件不恢复旧 15/83 固定目录，不改变项目自治、TypeScript-first、运行时中立与按风险验证原则。
6. 旧驾驶舱主题、壳体、令牌及资产竖切历史 ADR 保留作来源证据，不因本文件而改写；活动资产仍以当前 manifest、contract、source、tests 为准。
7. 平台能力 / 统一应用骨架 / 业务模块三层边界以 ADR-0077 为准：`platform/app/**` 是 Kaiwu 自身第一方应用装配，`platform/modules/**` 是 Kaiwu 自己的业务模块；用户创建的产品保持独立仓库与部署边界；驾驶舱只作应用组织方式与资产消费参考，不迁移其业务模块与数据，此前"吸收 cockpit 成果、迁移业务模块"的任务口径作废。

---

## 14. 实施阶段与依赖 DAG

### Phase 0 — 事实冻结与统一应用决策落档

- 维护本文件与 ADR/索引引用。
- 复核当前 main、开放 PR、已有 Studio/CLI/Workspace/Runtime 代码与真实消费者。
- 对 Studio/Developer Console 历史设计做冲突标注；不直接删除旧文档。
- 形成统一应用模块边界图、五区槽位映射、数据 owner 清单。

**验收：** 无“独立 Developer Console 是另一个产品”的现行歧义；用户路径和应用形态只有一个解释。

### Phase 1 — 前端基础与五区 Shell 生产化

- 逐项核对 cockpit 来源资产与 platform/frontend 资产；形成文件级 provenance/等价映射账本。
- 冻结五区几何、slots、导航、tabstrip、right-overlay、响应式与键盘行为契约。
- 补齐 token/theme/layout/component 依赖兼容关系和成熟度状态。
- 建立真实浏览器预览与资产工作台；视觉基线和关键交互回归。
- 不在此阶段重做所有业务页面；先把 Shell、tokens、theme、button/input/select/dialog/table/toast/icon 形成可信组合。

**验收：** 五区在桌面/窄屏可运行；所有尺寸/颜色来源唯一；布局与 CSS/JSON/TS 几何一致；主题可切换；关键状态与键盘路径通过真实浏览器测试；视觉差异可审查。

### Phase 2 — 统一应用骨架与模块装配

- 建立唯一 App composition root、统一 router/nav registry、auth context、module registry。
- 迁移/装配 Studio、Workspace/Project、AI Development、Assets、Delivery/Operations、Organization/Settings 页面到同一 Shell。
- 明确模块 public application API，防止跨模块私有 import。
- 统一全局错误、通知、加载、任务事件与审计上下文。

**验收：** 同一登录会话可在模块间导航；深链/刷新/标签切换工作；模块不各自渲染全局 Shell；服务端权限与 UI 导航一致。

### Phase 3 — Local Runtime 与本地项目访问闭环

- 统一 Local Runtime Port，接入现有 Workspace Manager/CLI。
- Studio 草稿、项目创建、项目发现、项目读取与任务执行通过授权 Port。
- 本地项目事实留在 Project/Workspace 文件中；平台索引可重建。

**验收：** 用户无需云账号可本地启动平台、发现多个独立 Git 项目、创建/查看项目、运行检查并得到证据；不越权读取工作区外路径。

### Phase 4 — Hosted 身份、组织与云端项目

- 统一用户/个人组织/团队/成员/项目授权。
- 建立可替换身份、持久化、队列、对象存储 Adapter。
- 云端项目创建与 Hosted Runtime 最小闭环。
- 云端 Project 索引/Workspace 引用/证据引用与本地事实分离。

**验收：** 注册用户进入同一五区应用；不同组织/项目数据隔离；用户可导出项目事实；无平台仓库运行依赖。

### Phase 5 — Hybrid Remote Runtime Node

- Node 注册、凭证、心跳、能力快照、撤销；
- 结构化任务协议、租约、幂等、事件和 Evidence；
- 本地授权目录访问和任务执行；
- 断连/重连/过期/撤销/重复消息恢复。

**验收：** Hosted 应用可展示本地项目索引并对授权节点发起项目检查/构建任务；节点离线时准确显示状态；无入站端口；不支持任意 shell。

### Phase 6 — 资产、任务与交付运营闭环

- 资产中心消费统一资产目录，支持预览/安装/diff/升级/卸载。
- AI 开发中心消费唯一 Task DAG 和任务事件。
- 部署运营通过 Provider Adapter 支持多平台。
- 建立成本、健康、回滚、日志和备份策略。

**验收：** 从 Studio 创建产品，到 AI 任务实施、质量证据、资产升级和部署运维，用户始终留在同一个 Kaiwu 应用内。

### 依赖关系

```text
P0 Architecture Freeze
  ├── P1 Five-zone Frontend Foundation
  │     └── P2 Unified Application Shell & Module Composition
  ├── P3 Local Runtime (depends on Project/Workspace contracts)
  └── P4 Hosted Identity & Control Plane
        └── P5 Hybrid Remote Node Protocol
P2 + P3 + P4 + P5
  └── P6 End-to-end Product Lifecycle
```

P1 的设计/验证可与 P3 的 Local Runtime 契约审计并行；P4 身份领域设计可并行于 P1/P3，但统一应用装配必须消费同一身份和导航契约。共享文件必须指定唯一写入者。

---

## 15. 风险、回滚与禁止事项

| 风险 | 控制 |
|---|---|
| 历史 Studio/Console 设计相互冲突 | 本文作为最新统一产品形态决策；保留旧文档并标记冲突，不静默删除 |
| cockpit 与 platform 双份前端资产 | provenance 账本、唯一 owner、迁移后 platform/frontend 为正式源 |
| 五区几何被页面私自覆盖 | 布局契约 + 单一几何源 + 三方一致性测试 |
| 先做 Hosted 导致本地项目难接入 | Project/Workspace/Runtime Location 解耦，先定义 Port |
| 云端访问用户电脑造成安全风险 | 节点主动出站、短期凭证、结构化任务、范围授权、审计、撤销 |
| 源码同步引入隐私和冲突 | 默认不上传源码；先元数据、再证据、最后按需 Git/文件访问 |
| 模块化单体边界失控 | module public API、依赖图门禁、单一 composition root |
| 把旧设计/归档当生产事实 | 以活动 manifest/contract/source/tests/CI 为准 |

禁止：
- 不得拆成多个面向用户的 Kaiwu 子产品分别部署。
- 不得另建独立 Developer Console 产品替代统一应用。
- 不得为 Studio、AI、资产中心等模块分别建立全局 Shell。
- 不得创建第二套 token/theme/layout/component 事实源。
- 不得把 Remote Runtime 实现成云端任意 SSH 或 shell 控制器。
- 不得把云端索引当作 Project/Workspace 源码事实。
- 未经用户授权不得生产发布、真实数据破坏、不可逆迁移、合并或删除他人 PR/分支。

回滚原则：架构文档/ADR 可通过后续新 ADR 修正；模块化单体可按边界逐步拆分但不得反向耦合；资产升级必须保留前版本和迁移证据；Runtime 协议须有版本协商与向后兼容窗口；同步层出现冲突时保留双方快照，不静默覆盖。

---

## 16. 正式验收清单

- [ ] Kaiwu 只有一个面向用户的平台应用、一个登录入口和一个统一导航。
- [ ] Studio、项目工程、AI 开发、资产、部署运营、组织设置均在同一应用内。
- [ ] 五区名称、职责、槽位、响应式和右侧覆盖层语义统一。
- [ ] 平台只有一个正式前端资产治理源；cockpit 仅为来源样板/回归参照。
- [ ] Design Tokens、Theme、Shell/Layout、Components、Patterns、Templates、Bindings 边界正交。
- [ ] Local/Hosted/Hybrid 共用同一 Use Case 和 UI，通过 Adapter 装配。
- [ ] Project、Workspace、Runtime Location 解耦；本地项目可被 Hosted 统一应用安全访问。
- [ ] Runtime Protocol 有 schema、状态机、幂等、租约、撤销、审计和 conformance tests。
- [ ] 项目事实、平台索引、任务状态和证据引用的所有权清晰。
- [ ] 全链路从创建、AI 开发、验证、交付到运营均在一个应用完成。
- [ ] 所有生产级成熟度声明有真实浏览器、视觉、无障碍、响应式和安全证据。
- [ ] 所有实施工作包按 DAG 分配唯一写入者，PR 合并与发布遵循授权边界。

## 17. 新会话上下文接续摘要

新会话继续本设计时，必须先读本节和引用的权威文件，不从聊天历史重新猜测：

1. **本文件**：统一平台应用与五区前端体系总架构；本轮最新决策。
2. `platform/governance/architecture/README.md` 与 `架构与治理索引.md`：当前架构入口。
3. `最终顶层架构定稿与完整施工总令.md`：长期目标与全局原则。
4. `Kaiwu全平台总体体系架构与分阶段建设总蓝图.md`：完整用户生命周期。
5. `前端产品体验与资产交付架构.md` + `platform/frontend/README.md`：前端资产规则和当前活动资产。
6. `专项-Kaiwu工作区与独立项目管理架构.md`：Workspace/Project/CLI 事实边界。
7. `Studio-开发者控制台-CLI产品形态与协作设计.md`：只读取 Studio 认知流程与 CLI 操作边界；其独立 Developer Console 产品形态已被本文件 UPA-01 取代。
8. 根 `AGENTS.md`、`platform/AGENTS.md`、相关 ADR 与全局任务 DAG：执行治理规则。

**当前已确认的关键事实：**
- 五区为 `rail/topbar/tabstrip/content/bottom`；`right-overlay` 是可选覆盖槽。
- 五区活动资产为 `platform/frontend/layouts/console`；当前活动 tokens/theme/components/icons/binding 清单见 `platform/frontend/README.md`。
- `qinglixiong/kaiwu-cockpit` 是驾驶舱来源样板，不是平台运行时依赖；其当前简化前端页面不是五区契约本身。
- 一个 Kaiwu 平台、一个应用、所有模块内嵌；Local/Hosted/Hybrid 是运行模式。
- 云端访问本地项目的推荐方案是本地 Remote Runtime Node 主动出站连接 + 结构化任务协议；默认不上传完整源码。
- Project 是独立自治主体；Workspace 组织项目引用；Runtime Location 表示实际 checkout/执行位置。
- 本文是目标设计，不代表 Phase 1–6 已施工或验收。

