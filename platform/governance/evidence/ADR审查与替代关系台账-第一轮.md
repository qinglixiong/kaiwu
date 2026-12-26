**状态：evidence / first-round historical ledger（2026-12-26）。** 本文只记录第一轮 ADR 审查，不是当前 ADR 替代关系唯一源。当前决策导航见 `platform/governance/decisions/README.md`；本轮全量文档处置见文档全面审查清单。

---

# ADR 审查与替代关系台账（第一轮）

> 状态：audit / 第一轮语义与范围裁决
> 日期：2026-12-26
> 当前 ADR 文件数：64（编号存在历史缺号，不等于连续 72 份）
> 说明：已核验全部 ADR 的标题、状态、日期和关联字段；已逐篇阅读 ADR-0001–0018，并重点审查架构/语言/项目自治相关 ADR。尚未逐一核验全部 ADR 对应的当前代码消费者与生产行为。本台账不是全部 ADR 的最终验收。

## 1. 当前最高层权威决策

| ADR | 状态 | 决策 |
|---|---|---|
| ADR-0070 | accepted | TypeScript-first、ESM-first；替代 ADR-0010 的 MJS-only 语言约束；不机械改名 |
| ADR-0071 | accepted | 项目自治、能力资产化、AI-native 软件生产目标架构；取代竞争性全仓目标基线及固定 15/83 物理架构 |
| ADR-0072 | accepted | Node 26 Active LTS、TypeScript 7.1.2、ESM-first；新 Node 工程基线，已由独立产品模板做 clean-checkout 验证；不授权全仓升级 |

## 2. 已确认的替代与范围修正

| ADR | 文件头状态 | 当前范围裁决 | 保留内容 / 不再生效的约束 |
|---|---|---|---|
| ADR-0001 | accepted | accepted，scope narrowed | Casbin/PERM 选型与行为规格可作为权限 capability 参考；D09 物理归属和 MJS 实现不再是目标 |
| ADR-0002 | accepted | accepted，scope narrowed | cool-admin checkPerm 语义保留为参考；Vue/D09 层码绑定退役 |
| ADR-0003 | accepted | accepted，scope narrowed | 用户-角色-菜单/按钮模型与行为测试保留；D09 目录和 MJS 入口不再是目标 |
| ADR-0004 | accepted | accepted，scope narrowed | scaffold-master 数据范围语义保留为候选能力/样板；D09 归位和硬编码框架绑定不再是目标 |
| ADR-0005 | accepted | accepted，scope narrowed | codegen/log/CRUD 等历史行为资产保留审计价值；不得默认成为平台核心或强制进入 D09 |
| ADR-0006 | accepted | accepted，scope narrowed | 变体、装配与边界审查经验保留；旧层码套装配和字符串扫描门禁不再是目标 |
| ADR-0007 | deprecated | deprecated | 公开入口与依赖封装思想保留；固定 Layer 目录/层码唯一身份退役 |
| ADR-0008 | accepted | accepted，scope narrowed | ESM package imports 封装思想保留；旧 layer-code alias 仅迁移兼容 |
| ADR-0009 | accepted | accepted，scope narrowed | cool-admin 外观/交互参考保留为可选设计资产；A10 物理路径和全产品复刻要求不再生效 |
| ADR-0010 | deprecated | deprecated | 内化来源/保真存档经验保留；统一 MJS 栈不再生效 |
| ADR-0011 | accepted | accepted，scope narrowed | Headless core、渲染模型与宿主适配分离保留；MJS-only、D09/A01/A02/A08 物理层码和无真实消费者时强制五宿主支持不再生效 |
| ADR-0012 | deprecated | deprecated | 参考项目装配经验保留；商业产品不得默认位于平台 projects/ |
| ADR-0013 | superseded | superseded | 平台 projects/ 仅保留参考/演示/验证样板，不再收编全部商业产品 |
| ADR-0014 | accepted | accepted，scope narrowed | Shell/Theme 声明机制只适用于消费平台 shell/design-system capability 的产品；不是所有产品强制功能 |
| ADR-0015 | accepted | accepted，scope narrowed | 多壳切换器是平台工作台/Control Center 的可选体验能力，不强制所有商业产品接入 |
| ADR-0016 | deprecated | deprecated | 行为等价、来源追溯与差异审查保留；15/83 分层重实现要求退役 |
| ADR-0017 | accepted | accepted，scope narrowed | Shell slots/Page Model 是共享 shell capability 契约；不要求每个产品页面实现全部槽位 |
| ADR-0018 | accepted | accepted，scope narrowed | Component Manifest/Catalog 只约束进入共享组件资产目录的组件；产品内部局部 UI 不必全部登记 |
| ADR-0026 | accepted | accepted，scope narrowed | 发布完整性、provenance、原子切换保留；旧 J10/层码发布路径不是唯一实现 |
| ADR-0027 | accepted | accepted，scope narrowed | 资源契约/CRUD/授权/审计作为可选业务 capability，不强制所有产品采用 |
| ADR-0028 | accepted | accepted，scope narrowed | 租户隔离、最小权限和安全默认保留；固定 10 域/83 层、MJS-only、零依赖约束退役 |
| ADR-0029 | deprecated | deprecated | Wave3 全案与 S28–S31 分卡推进是历史计划，不再定义当前平台路线 |
| ADR-0030 | deprecated | deprecated | 保留系统域、附件与服务端安全行为参考；旧层码、MJS、J10 固定实现退役 |
| ADR-0031 | deprecated | deprecated | 保留 Outbox、SSRF、幂等、审批等业务行为参考；旧层码和固定实现退役 |
| ADR-0032 | deprecated | deprecated | 保留数据权限、加密、异步任务和报表需求参考；旧层码、零依赖和固定算法退役 |
| ADR-0033 | deprecated | deprecated | 保留 AI 写审批/MCP/离线冲突等能力参考；旧层码、进程内唯一状态和 J10 拆包约束退役 |
| ADR-0034 | superseded | superseded by ADR-0071 | 历史分支整合与“所有 7 个项目收编平台仓库”决策不再生效 |
| ADR-0035 | accepted | accepted，scope narrowed | 表格组件仅在有多个真实消费者时成为共享设计系统资产 |
| ADR-0036 | deprecated | deprecated | 旧验收台单壳派生视图仅作参考；Control Center 目标架构取代其平台主界面地位 |
| ADR-0037 | superseded | superseded by ADR-0038; target layout superseded by ADR-0071 | 多派生站点/primary 与平台 projects/ 承载所有可运行物不再生效 |
| ADR-0038 | deprecated | deprecated | 单派生站点只保留为平台参考样板；正式产品/Control Center 走独立产品仓库 |
| ADR-0039 | accepted | accepted，scope narrowed | 内容所有权与发布预算原则保留；旧热铁盒上传字节阈值不是通用平台标准 |
| ADR-0040 | accepted | accepted，scope narrowed | 统一 dev server 仅为 workspace/platform 工具；产品仍必须独立 start/build/deploy |
| ADR-0041 | accepted | accepted，scope narrowed | 仓库/上下文/服务身份隔离保留；固定本机路径与旧记忆加载方式退役 |
| ADR-0042 | deprecated | deprecated | Docs-as-Code/契约派生文档保留；强制文档套件和全局活文档门禁退役 |
| ADR-0043 | accepted | accepted，scope narrowed | Web Component/iframe adapter 仅在真实嵌入需求出现时采用 |
| ADR-0037 | superseded | superseded | 已由 ADR-0038 收口 |
| ADR-0044 | accepted | accepted，scope narrowed | 目录发现与治理思想保留；15 System 固定物理结构不再生效 |
| ADR-0045 | superseded | superseded | 固定按 15 System 迁移物理目录的要求被 ADR-0071 取代 |
| ADR-0046 | deprecated | deprecated | 显式声明与真实依赖验证思想保留；System 门面、systems 强制字段和旧配方硬约束退役 |
| ADR-0047 | accepted | accepted | “产品为主体、平台为可选能力库”仍是核心决策，由 ADR-0071 明确为独立产品仓库 |
| ADR-0048 | deprecated | deprecated | 版本化能力目录/依赖图思想保留；五层补齐、System 门面与层码实现退役 |
| ADR-0049 | accepted | accepted，scope narrowed | Headless/统一组件契约保留；TS-first，按真实消费者选择宿主绑定 |
| ADR-0050 | accepted | accepted，scope narrowed | Shell/Theme 分离只约束消费共享 Shell 的产品 |
| ADR-0051 | accepted | accepted，scope narrowed | 四层 token 体系仅作为共享设计系统标准，不强制所有产品采用 |
| ADR-0052 | accepted | accepted，scope narrowed | provider/host 能力事实与 adapter 可换装保留；矩阵不要求穷举未使用组合 |
| ADR-0053 | accepted | accepted，scope narrowed | 多壳能力预检仅适用于消费共享多壳 capability 的产品 |
| ADR-0054 | accepted | accepted，scope narrowed | 设置中心是 Control Center/共享 Shell 能力，不是所有产品强制底线 |
| ADR-0055 | proposed | remains proposed | 浏览器运行时优先方向未批准；渲染拓扑按产品需求决策 |
| ADR-0065 | superseded | superseded | 不再是全仓目标基线 |
| ADR-0069 | superseded | superseded | 不再是目标架构候选正本；三层冻结结构不生效 |

## 3. 已逐篇审阅的早期 ADR 决策族

### 3.1 权限内核与外部资产内化（ADR-0001–0006）

这些 ADR 的业务意图仍有价值：权限判定、角色/菜单/按钮、数据范围、审计/日志、代码生成器等规则可作为能力参考和回归基线。问题在于它们把实现落在 D09，并以 MJS、层码、硬编码套装配和旧 imports-map 组织。

当前裁决：
- 不因 ADR 仍为 accepted 就认定 D09 是未来权限 capability 的物理归属。
- 后续先盘点真实消费者、授权模型、数据范围语义和外部 provider，再决定归入 IAM/authorization capability 的具体边界。
- 长期维护的核心业务逻辑迁移为 TypeScript；Casbin 等外部引擎通过 port/adapter 隔离。
- scaffold-master/cool-admin 的样板功能不得自动提升为平台必备核心能力。

### 3.2 Headless、壳、主题与组件（ADR-0009、0011、0014–0018）

仍有效的原则：
- 交互/状态内核与框架渲染绑定分离；
- 页面模型与 Shell 契约分离；
- 共享组件有明确 manifest、Schema、公开入口和一致性测试；
- 主题/壳可选，不把平台默认样式强加给所有产品。

收窄后的适用范围：
- 多框架绑定按真实消费者建设，不预先承诺五种宿主。
- 多壳切换、完整 12 槽位、共享组件目录只约束消费对应 capability 的产品。
- 局部产品 UI 不必全部注册为平台共享组件。
- A10/A01/C05 等物理目录仅是历史实现位置，不再定义新能力边界。

### 3.3 产品、运行时与项目自治（ADR-0012–0015、0038、0040、0041、0047）

有效方向是产品自治、平台能力按需消费、workspace 仅作本地协调。具体落地以 ADR-0071 为准：
- 每个商业产品默认独立 Git 仓库；
- platform/projects 只保留参考/演示/验证项目；
- workspace 不成为产品运行时依赖；
- Shell/Theme/项目切换器只在真实产品体验需要时接入。

### 3.5 Wave3 业务装配套与验收台（ADR-0026–0036）

ADR-0027/0028 的资源契约、CRUD、授权、租户隔离和安全默认可保留为可选业务 capability 的行为参考；ADR-0026 的发布完整性、provenance、原子切换和回滚经验仍适用，但具体实现必须可替换。

ADR-0029–0033 是 2026-12-21 的 Wave3 历史实施计划，明确要求 MJS-only、绝对零第三方依赖、固定 10 域/83 层和特定 J10 预算。这些约束与 ADR-0070/0071/0072 冲突，已标记 deprecated。其安全行为、状态机、审批、Outbox、敏感数据、异步任务和 AI 写授权可作为需求/测试参考，不等于必须保留原代码或原实现。

ADR-0034 的历史分支整合决策将 7 个可运行项目统一收编进平台仓库，与当前独立产品仓库原则冲突，已 superseded。ADR-0035 的共享表格组件只在多个真实消费者存在时保留为平台资产；ADR-0036 的旧验收台单壳派生视图不再定义 Control Center 的目标体验。

### 3.7 设计系统与部署能力（ADR-0049–0055）

ADR-0049 的 Headless 内核与多宿主薄绑定、ADR-0050/0051 的 Shell/Theme/token 领域边界、ADR-0052 的部署宿主能力事实与 provider adapter、ADR-0053/0054 的共享壳能力与设置中心均保留为**消费相应共享 capability 的产品**的标准。它们不是所有独立产品都必须实现的功能清单。新实现遵循 TypeScript-first；框架绑定、壳槽位、主题系统、部署拓扑和适配器数量按真实消费者与目标环境决定，避免穷举无用组合。

ADR-0055 仍为 proposed。其“浏览器运行时为主、SSR 非必需”没有被批准；仅保留渲染/计算位置与数据/身份位置解耦、provider adapter 可替换的讨论价值，未来按产品需求重新决策。

### 3.6 派生站点、workspace 与文档治理（ADR-0037–0043）

ADR-0037 已被 ADR-0038 收口，但 ADR-0038 的“平台仓库中唯一派生站点/console”实现也不再是商业产品架构。按 ADR-0071，正式 Control Center/商业产品必须独立仓库；平台内 console 保留为参考样板。

ADR-0039 的内容所有权、生成投影和发布预算原则继续有效，具体字节/文件数量限制必须由实际 provider plan 决定。ADR-0040 的统一开发服务只属于 workspace/platform tooling，不能成为产品运行时依赖。ADR-0041 的仓库和上下文隔离原则仍有效，但固定本机绝对路径和旧 Workbuddy 记忆路径不再适用。ADR-0042 的契约派生文档与 Docs-as-Code 思想保留，强制每个项目三件套和全局活文档门禁退役。ADR-0043 的容器桥接只在实际 Web Component/iframe 嵌入需求出现时作为 adapter 采用。

### 3.4 目录与能力治理（ADR-0007/0008、0044–0049、0062/0063）

保留唯一事实源、公开入口、版本、provenance、依赖图和生命周期等思想；旧 15/83 目录、层码 alias、System facade、project systems 声明和层卡生成器仅作迁移输入。新能力以 capability manifest、public entrypoint、contract 和消费者图组织。

## 4. 仍需逐篇实现核验的 ADR

| ADR 范围 | 当前审阅状态 | 下一步 |
|---|---|---|
| ADR-0001–0018 | 正文已逐篇阅读并补充范围注记；尚未核验所有消费者与运行行为 | 按 IAM、Headless、Shell、Design System 能力切片核验 |
| ADR-0026–0036 | 正文已逐篇审阅并补充范围/状态裁决；尚未核验全部代码消费者 | 业务装配套按可选 capability/参考样板处理；Wave3 施工计划与旧验收台实现退役 |
| ADR-0038–0043 | 已核验标题/状态；未逐篇实现核验 | 审查派生站点、开发服务、文档与容器适配器 |
| ADR-0044–0055 | 已逐篇阅读并补充范围注记；ADR-0055 仍 proposed；未逐项核验所有代码消费者 | capability/catalog/imports-map、共享 design-system 与部署 adapter 的消费者核验 |
| ADR-0050–0054 | 尚未逐篇语义核验 | 审查 Shell/Theme/部署契约实际消费者与维护成本 |
| ADR-0055 | proposed | 不得视为已批准；结合真实产品拓扑重新评估 |
| ADR-0056–0063 | 尚未逐篇语义核验 | 审查设计系统、多端交互与局部导航决策 |
| ADR-0066–0068 | 已核验方向；未完成全部实现证据 | 对齐验收台退役、门禁与局部验证新流程 |
| ADR-0070–0072 | accepted | 持续验证语言政策、工具链、模板和 CI 一致性 |

## 5. ADR 治理规则

1. ADR 记录稳定决策，不记录每个施工步骤、普通 bug 或每次文件移动。
2. accepted 决策必须有明确范围、决策者、后果和替代关系；proposed 不等于生效。
3. 变更旧决策时新建 ADR，旧 ADR 加 deprecated/superseded 注记；保留原始背景，不重写历史事实。
4. 纯实施细节、短期施工计划和测试证据放在设计规格/回执，不升级为 ADR。
5. ADR 索引状态必须与文件头一致；不得索引仍显示 accepted 而正文已 superseded。
6. 新 ADR 可以只替代旧决策中的某项实现约束，不得误删仍有效的领域契约。
7. 不确定是否仍有消费者的决策，标记待复核；不擅自删除资产或历史证据。

## 6. 后续逐篇实现核验方法

对剩余每份 ADR 补齐：
- 原始决策意图；
- 当前实现路径与 HEAD 证据；
- 当前消费者、外部依赖和产品；
- 是否与 ADR-0070/0071/0072 冲突；
- 保留、收窄、deprecated 或 superseded 结论；
- 必须同步的标准、模板、生成器、门禁、测试和文档；
- 如需迁移，给出批次、行为基线、验收与回滚。

只有正文、消费者和实际行为均完成核验后，才能把本台账升级为最终 ADR 审查结论。
