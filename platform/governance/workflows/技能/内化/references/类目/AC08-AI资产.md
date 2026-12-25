**ARCHIVED / LEGACY AC01–AC10 TAXONOMY.** Historical reference only; current AI roles and context rules are in AGENTS and the AI loading protocol.

---

# AC08 · AI 资产（G01–G09 操作卡）

> 类目真源：`platform/governance/archive/legacy-15-83/内化资产类目.json` 的 `AC08`。
> 总纲：`references/内化资产类目规程.md`；流程/证据/ADR/债：`references/内化外部资产.md`；逐层映射：`references/内化映射逐层推演.md`；许可与深度：`references/内化标准与方式.md`。
> 本卡适用于：数据管道/数仓/模型接入/提示上下文/RAG/Agent 与工具编排/推理/评测护栏/训练微调（G01–G09）。**先确认原项目确实带 AI 资产；不涉及 AI 的项目不留本域任何层。**

## 一、归位层码与变体轴

- 归位层码：**G01–G09 AI 平台域**；外部 SDK/驱动只住本层/本域适配器，不得渗入内层（依赖朝内，`#g03`–`#g09` 门面）。
- 层码与承载物：

| 层码 | 承载物 | 契约要点 |
|---|---|---|
| G01/G02 | 数据管道/数仓指标口径 | 采集与指标口径唯一；无则不留 |
| G03 | 模型接入网关与供应商适配 | 请求/响应归一化、成本估算、多供应商回退、可注入 `fetchImpl` |
| G04 | 提示与上下文/记忆 | Prompt 版本化；上下文装配可测试 |
| G05 | 检索增强（向量/切分/召回） | 检索结果脱敏与权限过滤；可替换向量库 |
| G06 | Agent 与工具编排 | 工具注册表、审批门、沙箱、写动作幂等与审计 |
| G07 | 模型托管与推理（可选） | 无则不留；资源调度与监控 |
| G08 | 评测与护栏 | 评测集/指标/护栏/反馈闭环可复现 |
| G09 | 训练与微调（可选） | 数据与版本发布准入；无则不留 |

- 变体轴与绑定时机：
  - 模型路由/供应商（G03）：运行期配置（模型目录、回退链、限流冷却）。
  - prompt 模板与上下文装配（G04）：运行期/版本化发布。
  - 向量库/切分策略（G05）：运行期装配。
  - 工具注册与编排策略（G06）：运行期装配；**写动作强制审批**。
  - 推理部署（G07）与训练发布（G09）：部署期/可选，无则不留。

## 二、套规划模板

必填列（缺一不开工；模板见 `references/模板/内化套规划模板.md`，套规划未过目不动第一行代码）：

- 套清单：模型网关供应商适配/prompt 模板套/RAG 检索套/Agent 工具套/评测集各几套、目录名、落哪层（G01–G09）。
- 轴：模型供应商/prompt 版本/向量库/工具套分别复用基线 / 新增变体 / 不开轴。
- 契约：chat 请求归一化与 usage、provider 接口、prompt 版本 schema、工具 schema 与人工审批、评测指标。
- 开关与绑定时机：运行期模型路由/开关；prompt 版本化；推理与训练走部署期。
- 兼容矩阵：模型供应商 × 检索后端 × 工具套 × 项目组合（见第七节）。
- 过渡与退出：灰度模型/prompt 回退路径、退出条件（临时方案进技术债台账）。
- 不做清单：不接的供应商、不迁的 AI 功能，及原因（记技术债 id）。

## 三、深度判法

- 默认 `refactor`：原项目带 AI 能力且需长期接入骨架，按我们骨架规格重实现。
- `replatform`：模型服务/向量库等外部能力以适配器接入，外部语义经 ACL 翻译。
- `retain`：只做模型 API 调用封装、不迁内部逻辑；不引入内部模型/知识库实现。
- 其余 `rehost / repurchase / retire` 判法同 AC01 通用总纲（6 类 DEPTHS 封闭词表）。

## 四、输入·落位·契约

| 输入 | 落位 | 契约要点 |
|---|---|---|
| 原项目模型调用/provider 封装/回退与重试策略/成本口径 | `archive/legacy-platform/ai-platform/G03_model_gateway/`（`gateway.mjs`、`normalize.mjs`、`provider-openai.mjs`、`gateway-helpers.mjs`） | 请求/响应归一化（messages/finish_reason/usage tokens）；`estimateCost` 成本估算；多供应商回退；`fetchImpl` 可注入便于测试与换供应商；429/5xx 可重试、4xx 不可重试 |
| 原项目 prompt 模板与版本、上下文装配与记忆策略 | `archive/legacy-platform/ai-platform/G04_prompt_context/`（`registry.mjs`、`template.mjs`、`context.mjs`、`memory.mjs`） | Prompt 版本化：版本号正整数、历史版本不可覆盖、激活/回滚；上下文装配纯函数可测试；prompt 不写死在代码/视图 |
| 原项目向量化/知识库/切分/召回与重排行为 | `archive/legacy-platform/ai-platform/G05_rag/`（`embedder.mjs`、`chunk.mjs`、`vector-store.mjs`、`pipeline.mjs`） | 检索结果脱敏与权限过滤；向量库接口形状可替换（Milvus/pgvector/Qdrant 等适配器）；召回口径可复现 |
| 原项目 Agent 编排循环、工具注册、人工审批、沙箱边界 | `archive/legacy-platform/ai-platform/G06_agent/`（`schema.mjs`、`tools.mjs`、`contract-tools.mjs`、`runner.mjs`） | 工具注册表；`x-requiresApproval` 审批门；编排状态机 `completed/awaiting_approval`，`resume()` 带审批继续；写动作幂等（`idempotencyKey`）、`approvalId` 留痕、`dryRun` 影子侧不写生产；执行与审批/幂等/审计一律走 C01 AI 操作（`aiOps.invoke`） |
| 原项目数据管道/数仓指标口径（如有） | `archive/legacy-platform/ai-platform/G01_data_pipeline/`、`archive/legacy-platform/ai-platform/G02_data_warehouse/` | 采集与指标口径唯一；无则不留 |
| 模型托管与推理需求（如有） | `archive/legacy-platform/ai-platform/G07_inference/`（`model-registry.mjs`、`scheduler.mjs`） | 可选，无则不留；资源调度与监控在位 |
| 原项目评测集/护栏/反馈闭环 | `archive/legacy-platform/ai-platform/G08_evaluation/`（`evaluator.mjs`、`guardrails.mjs`、`scorers.mjs`、`ai-eval.mjs`） | 评测集/指标/护栏/反馈闭环可复现；护栏覆盖输入/输出双向（PII 脱敏、敏感词、长度上限、提示注入启发式），拦截记 `GUARDRAIL_BLOCKED` 与 redacted 记录 |
| 训练与微调流程（如有） | `archive/legacy-platform/ai-platform/G09_training/`（`dataset.mjs`、`finetune.mjs`、`hyperparams.mjs`、`registry.mjs`） | 可选，无则不留；数据与版本发布准入 |

- 通用契约：AI 输出不得绕过业务规则与权限；写动作走审批/幂等/审计/回滚或补偿；模型调用归一化与依赖可注入，便于测试与换供应商；AI 资产默认不引入外部框架，外部 SDK 走适配器；**评测与护栏是上线门槛，不是事后报告**。
- 准入沿用通用规程：许可 SPDX id＋LICENSE/NOTICE 保留＋风险读数＋provenance（URL＋commit/tag＋快照 sha256），缺一停；refactor 取洁净室重实现，不复制受保护表达。

## 五、证据与反例

**证据（缺一不可）**：
1. L1 Golden Master：固定输入下请求归一化/成本/回退行为快照（注入假 provider，不打真实网络）；两次干净运行逐字节一致，含 plant-violation 自证。
2. L2 工具 schema/prompt schema 契约测试：工具定义、审批标记、prompt 版本契约有消费者驱动断言。
3. L3 双跑：新旧 prompt/模型路由对照评测集，差异按类别收敛；影子侧绝不写生产。
4. L4 评测报告、护栏拦截记录、成本与延迟度量；评测集覆盖本批兼容矩阵组合。
5. 写动作链路证据：审批记录、幂等键、审计留痕（不落业务明文）、回滚/补偿路径可演练。

**反例（任一即不算完成）**：
- ❌ 自然语言筛选拼 SQL，或在工具/检索里用 `eval` 执行拼接表达式。
- ❌ AI 写动作不审批、不幂等，或审计落业务明文。
- ❌ 模型 SDK 类型/客户端直通业务内核，未走 G03 网关与适配器。
- ❌ prompt 写死在代码/视图，无版本化、不可回滚。
- ❌ 评测缺失，或用未声明指标宣称支持某能力。
- ❌ 把 AI 能力当成必选功能塞给不涉及 AI 的项目（无则不留）。
- ❌ 检索结果未做脱敏与权限过滤，或向量库写死不可替换。

## 六、登记·开关·绑定时机

- 内化登记：`platform/governance/archive/legacy-15-83/内化登记.json`，条目须含 `asset_classes`（含 `AC08`）、`depth`、`source`、`license_spdx`、`owner`、`warranty_until`、`exit_condition`；`note` 记录 AI 开关、模型供应商依赖与降级路径。
- 变体登记：新套/新变体才登记 `platform/governance/archive/legacy-15-83/选型套登记.json`；加套不改基线字节。
- 开关与绑定时机：模型路由/prompt/工具走运行期；推理与训练发布走部署期。供应商切换必须有降级路径。
- 关键决策写 ADR（`platform/governance/decisions/`）；临时方案/刻意差异进技术债台账（`platform/governance/evidence/技术债台账.json`）；同批做 AC09 控制面二次内化（外源自带规则/门禁/流程/执行卡/文档盘点映射，见 AC09 卡）。

## 七、兼容矩阵

- 必填 **模型供应商 × 检索后端 × 工具套 × 项目** 组合矩阵，逐组合标 ok/blocked＋依据。
- 模型/供应商切换需要降级路径（回退链、限流冷却）；评测集必须覆盖该组合，未覆盖组合不得宣称支持。
- 工具套与写动作审批门绑定：任何写动作工具在矩阵中标注是否需人工审批。

## 八、门禁命令

- `node platform/governance/archive/legacy-governance/J03_rules/门禁/检查依赖方向.mjs`
- `node platform/governance/archive/legacy-governance/J03_rules/门禁/检查语义边界.mjs`
- `node platform/governance/archive/legacy-governance/J03_rules/门禁/检查业务装配套.mjs`
- `node platform/governance/archive/legacy-governance/J03_rules/门禁/检查软件目录.mjs`
- 层内测试：`node --test archive/legacy-platform/ai-platform/G03_model_gateway/tests/model-gateway.test.mjs`；`node --test archive/legacy-platform/ai-platform/G04_prompt_context/tests/prompt-context.test.mjs`；`node --test archive/legacy-platform/ai-platform/G05_rag/tests/rag.test.mjs`；`node --test archive/legacy-platform/ai-platform/G06_agent/tests/agent.test.mjs`；`node --test archive/legacy-platform/ai-platform/G08_evaluation/tests/ai-eval.test.mjs`
- 治理口径与登记：`node archive/legacy-platform/quality/J06_scripts/脚本/检查内化与教学.mjs`（R-CN-19/20/23/30）
- 统一入口：`node platform/tools/check-all.mjs`

## 九、示例路径

- `archive/legacy-platform/ai-platform/G03_model_gateway`
- `archive/legacy-platform/ai-platform/G03_model_gateway/tests/model-gateway.test.mjs`
- `archive/legacy-platform/ai-platform/G04_prompt_context`
- `archive/legacy-platform/ai-platform/G04_prompt_context/tests/prompt-context.test.mjs`
- `archive/legacy-platform/ai-platform/G05_rag`
- `archive/legacy-platform/ai-platform/G05_rag/tests/rag.test.mjs`
- `archive/legacy-platform/ai-platform/G06_agent`
- `archive/legacy-platform/ai-platform/G06_agent/tests/agent.test.mjs`
- `archive/legacy-platform/ai-platform/G08_evaluation`
- `archive/legacy-platform/ai-platform/G08_evaluation/tests/ai-eval.test.mjs`
- 可选层（无则不留）：`archive/legacy-platform/ai-platform/G07_inference`、`archive/legacy-platform/ai-platform/G09_training`
