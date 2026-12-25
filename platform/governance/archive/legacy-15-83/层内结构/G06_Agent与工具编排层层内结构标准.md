# G06 Agent与工具编排层 · 层内结构标准

> 层码 `G06` · 被驱动侧适配器（外圈） · 唯一事实源：`governance/J02_docs/层内结构/data/G06.json`（本文由生成器产出，勿手改）；通用口径见 [`层内结构通用范式.md`](../%E5%B1%82%E5%86%85%E7%BB%93%E6%9E%84%E9%80%9A%E7%94%A8%E8%8C%83%E5%BC%8F.md)。
> 上位：`governance/J02_docs/分层标准.md` §三（G06 Agent 与工具编排层：工具注册表、编排循环、沙箱、人工审批）；§四 依赖规则。
> 迁移源：无旧实现（Wave2 前 G06 仅层卡）。

## 一、对象与边界

- 对象：**工具参数校验**（JSON Schema 常用子集：type/required/properties/additionalProperties/enum/minimum/maximum/minLength/maxLength/minItems/maxItems/items，错误定位到字段路径）、**工具注册表**（名称白名单、description 必填、parameters 须为 `type:object`、handler 同步/异步、重名冲突、OpenAI tools 格式定义、`requiresApproval` 标记）、**编排循环**（ReAct 式：模型→工具批次→观察→再思考；兼容 OpenAI 原始响应形状与归一化形状；可恢复错误回传模型；人工审批挂起 `awaiting_approval` 与 `resume()` 恢复；步数上限 `max_steps`；工具结果截断）。
- 交付物：`src/errors.mjs`（`AgentError`）、`src/schema.mjs`（`validateArgs`/`assertArgs`）、`src/tools.mjs`（`createToolRegistry`）、`src/runner.mjs`（`createAgentRunner`）、`src/index.mjs`＋`tests/agent.test.mjs`。
- 消费者：C 域业务 Agent（查价/下单/退款等工具注册后编排）、G03 模型网关（`model.chat` 适配）、G04 上下文装配（初始 `messages` 由上下文层产出）、审批界面（传入 `approve` 回调或对 `pending` 调用 `resume`）。
- 不管：模型路由与重试（G03）、提示与上下文预算（G04）、工具真实业务实现（C 域；本层只注册与执行）、工具参数 schema 的完整 JSON Schema 规范（Draft 2020-12 的 `$ref`/`oneOf` 等未覆盖）、工具调用的沙箱隔离/资源限制（进程/容器级，属部署平台）、真实网络外呼测试（一律注入替身）。

## 二、权威来源（一手）

- OpenAI Function calling（tool call 的 `id`/`name`/`arguments`，单轮可并行多个调用）：https://www.shturl.cc/743135dbba9cd2148018aaa2befdbe77
- OpenAI tools 定义（`type:"function"`、`parameters` 为 JSON Schema、strict 模式要求 `additionalProperties:false` 与全部字段必填）：https://www.shturl.cc/db68fc983e1f4983e2ef6346e641e76a
- OpenAI Threads tool call objects（工具调用对象与结果回填形状）：https://www.shturl.cc/8ea27670de7cbef02007aa6929e0d7cd
- ReAct: Synergizing Reasoning and Acting in Language Models（Yao et al. 2023，思考-行动-观察交替）：https://arxiv.org/abs/2210.03629 ｜ PDF：https://arxiv.org/pdf/2210.03629.pdf

## 三、14 维覆盖

> 现状证据（迁移前）：G06 仅层卡（无实现）。

| # | 维度 | 行业最优形态 | 本项目现状 | 线位（目标） | 差距 | 代价 | 本轮做不做 |
|---|---|---|---|---|---|---|---|
| 1 | 理念与目标 | 模型只负责「选工具+给参数」，应用负责校验、审批、执行、留痕；出错可自愈不崩 | 仅层卡 | 行业线 | 缺实现 | 中 | 做 |
| 2 | 结构与边界 | 参数校验 / 注册表 / 编排循环 三件分离；模型与工具均外部注入 | 无 | 行业线 | — | 小 | 做 |
| 3 | 契约与接口 | `validateArgs(schema,value)`/`assertArgs`；`createToolRegistry()` → `register/get/has/names/definitions/execute`；`createAgentRunner({model,tools,maxSteps,maxToolResultChars})` → `run({user?\|messages?,approve?,maxSteps?})`、`resume(paused,{approve,maxSteps?})` | 无 | 行业线 | 形状由本层定义 | 中 | 做 |
| 4 | 命名与术语 | tool / registry / definition(type:function) / toolCall{id,name,arguments} / toolCallId / trace / pending / approval(approved/denied) / status(completed/awaiting_approval/max_steps) / step | 无 | 行业线 | — | 无 | 做 |
| 5 | 单一真源 | 工具定义只来自注册表（`definitions()` 返回副本）；一轮内模型给出的一组 toolCalls 按给定顺序串行执行并一一对应结果；审批判定在批次执行前统一完成；`trace` 是执行留痕唯一事实 | 无 | 行业线 | — | 无 | 做 |
| 6 | 代码书写 | 零外部依赖 ESM；模型/工具/审批函数全部注入；错误统一 `AgentError{code}`；消息对象逐次克隆，不篡改调用方传入的 `messages` | 无 | 行业线 | — | 小 | 做 |
| 7 | 测试与验收 | schema 校验各关键字与路径定位；注册表校验/冲突/定义格式/副本隔离/同步异步 handler/参数错 `ARGS_INVALID`/未注册 `TOOL_NOT_FOUND`/handler 抛错 `TOOL_FAILED`；编排循环：单工具→最终答案的消息序列与请求形状、OpenAI 原始响应形状（`tool_calls` + 字符串 arguments）、可恢复错误（未知工具/参数错/执行失败/空 arguments）回传后自愈、审批 true 执行与 false 拒绝（handler 不被调用、模型收到 `APPROVAL_DENIED`）、无审批函数挂起 `awaiting_approval`（不执行任何工具）→ `resume` 恢复（批准/拒绝两路）、步数上限 `max_steps` 与单次覆盖、结果截断、配置/消息/模型异常（`MODEL_ERROR`/`APPROVAL_ERROR`）、缺省 `call_i`、多工具批次顺序、调用方消息不被篡改、端到端确定性 | 无 | 行业线 | 统一入口登记 | 中 | 做 |
| 8 | 可访问性与合规 | 不适用（服务端基础设施）；审批留痕在 `trace`（`approval: approved/denied`）可审计；本层不打印工具参数与结果到日志 | — | 不适用 | — | — | 不适用 |
| 9 | 性能与体积 | 工具按批次顺序执行（确定性优先）；`maxSteps` 与 `maxToolResultChars` 双上限防失控；不做并行执行/流式 | 无 | 合格线（参考实现） | 并行工具执行与流式归后续演进 | 中 | 本轮不做（接口已留） |
| 10 | 安全与权限 | 参数先校验后执行（`additionalProperties:false` 可拒绝多余字段）；工具名白名单；危险工具 `requiresApproval` 强制审批，无审批函数即挂起（fail-closed）；结果截断防上下文撑爆 | 无 | 行业线 | 进程级沙箱/网络白名单属部署平台 | 中 | 做（应用层） |
| 11 | 文档与上手 | 层内标准＋测试即用法 | 新写 | 行业线 | — | 无 | 做 |
| 12 | 治理与演进 | 新工具＝`register` 一行；审批策略可接外部审批系统（`approve`/`resume` 回调即接口）；`model.chat` 适配任意网关 | 无 | 行业线 | 审批持久化与会话状态存储未落（由调用方保存 `paused` 结果） | 中 | 本轮不做（演进项） |
| 13 | 生态与工具链 | tools 定义与 tool 消息形状对齐 OpenAI Function calling；兼容 `choices[0].message` 原始响应；循环语义对标 ReAct | 无 | 行业线 | 未透传 OpenAI `strict:true` 与流式 tool calls | 中 | 提案 |
| 14 | 多端与可移植 | 纯 JS ESM（`async/await`、`structuredClone`），无 Node 内置依赖；浏览器/边缘/Node 同跑 | 无 | 行业线 | — | 无 | 做 |

三条线：**合格**＝能解析一次工具调用并执行；**行业（本轮目标）**＝JSON Schema 子集参数校验＋注册表（OpenAI tools 定义）＋ReAct 循环＋可恢复错误回传自愈＋危险工具人工审批（挂起/恢复双路径，fail-closed）＋步数上限与结果截断＋完整 `trace` 留痕；**更好**＝并行工具执行与流式事件＋持久化审批与会话恢复＋完整 JSON Schema（`$ref/oneOf`）＋工具调用指标与成本（接 G03 日志与 G08 评测）（代价：外部状态存储与复杂度，本轮不做）。

## 四、层内结构（目录约定）

```
ai-platform/G06_agent/
├── README.md                  # 层卡（生成物，不手改）
├── src/
│   ├── index.mjs              # 统一出口
│   ├── errors.mjs             # AgentError
│   ├── schema.mjs             # validateArgs / assertArgs
│   ├── tools.mjs              # createToolRegistry
│   └── runner.mjs             # createAgentRunner
└── tests/agent.test.mjs
```

规则：
- **参数校验**：`type` 支持 `object/array/string/number/integer/boolean/null`（可数组；`number` 接受整数）；`required` 缺失、`additionalProperties:false` 下的多余键、`enum`、`minimum/maximum`、`minLength/maxLength`、`minItems/maxItems`、`items` 递归；错误路径形如 `tags[1]`、`a.b`；`assertArgs` 抛 `ARGS_INVALID`（`details.errors`）。
- **注册表**：工具名 `[A-Za-z0-9_.-]{1,64}`，重名 `TOOL_CONFLICT`，缺 description/handler 或 `parameters.type !== 'object'` 抛 `TOOL_INVALID`；`definitions()` 输出 `[{type:'function', function:{name,description,parameters}}]`；`execute(name,args)` 先校验再调用 handler（可异步），非 `AgentError` 异常包装为 `TOOL_FAILED`（`details.tool`）。
- **响应归一化**：接受 `{content, toolCalls:[{id?, name, arguments(对象或 JSON 字符串)}]}` 或 OpenAI `choices[0].message`（`tool_calls[].function.{name,arguments}`）；缺 `id` 补 `call_${i}`；`arguments` 为字符串时 `''`→`{}`，非法 JSON/非对象 抛 `MODEL_ERROR`；`content` 缺省 `''`。
- **循环**：`run({user})`→`messages=[{role:'user',content:user}]`；`run({messages})` 校验每条 `{role ∈ system/user/assistant/tool, content: string}`（`user` 与 `messages` 二选一）。每步调用 `model.chat({messages(克隆), tools: definitions(), step})`：无 toolCalls→追加 assistant 消息返回 `completed`；有 toolCalls→先追加带 `toolCalls` 的 assistant 消息；若批次中有 `requiresApproval` 的工具且本次无 `approve` → 返回 `awaiting_approval`（`pending` 列出待审批调用，不执行任何调用，`trace` 为空）；否则逐个执行：未注册→`error/TOOL_NOT_FOUND`、需审批被拒→`denied/APPROVAL_DENIED`、校验或执行失败→`error/ARGS_INVALID|TOOL_FAILED`、成功→`ok`+`result`；每条结果作为 `{role:'tool', toolCallId, name, content}` 追加（字符串原样、对象 `JSON.stringify`、超 `maxToolResultChars` 截断加 `…[truncated]`、错误为 `错误[CODE]: message`）。`approve(call,{step,tool})` 返回 `true` 或 `{approved:true}` 才算批准，异常抛 `APPROVAL_ERROR`。步数耗尽返回 `max_steps`；模型调用异常抛 `MODEL_ERROR`（不重试，重试归 G03 网关）。
- **恢复**：`resume(paused,{approve,maxSteps?})` 校验 `paused.status==='awaiting_approval'` 且消息末尾为带 toolCalls 的 assistant；先执行挂起批次（审批此时必须提供），再以 `step = paused.steps + 1` 继续循环；`paused.stepLimit` 保留原上限。

## 五、对业务项目开发期的要求（将来好接 AI）

> 通用口径（十条）统一住 [`层内结构通用范式.md`](../%E5%B1%82%E5%86%85%E7%BB%93%E6%9E%84%E9%80%9A%E7%94%A8%E8%8C%83%E5%BC%8F.md) §四，本节只写本层特有要求。

- **先把业务能力做成“函数/接口”，再包成工具**：将来给 AI 调用的是稳定的应用服务/接口（入参出参有校验），绝不提供“万能 SQL / 万能脚本”工具；工具实现住业务/接口层，注册统一在 `C05_composition_root` 装配根完成，业务不自己拼 `tools` 定义。
- **工具命名与参数 Schema 按业务语义写**：`query_stock`、`query_price`、`create_purchase_draft` 这类动词＋对象命名；`parameters` 用 `type:object`＋`required`＋`additionalProperties:false`（对齐 OpenAI strict 模式），业务代码里每个可被 AI 调用的入口都要有对应工具描述。
- **只读与写操作分开，写操作标注 `requiresApproval:true`**：查数类只读工具与改价、改库存、开单、退款等写工具分名分权；写工具必须经人工审批（`approve` 回调或 `paused → resume`），不提供跳过审批的旁路。
- **可能被重试的工具必须幂等**：模型可能重复调用同一工具，写工具要以业务幂等键（H06/订单号/请求 id）去重，保证重复调用不产生双份单据或重复扣减。
- **审批与调用要能落到业务单据上**：业务单表预留“来源=AI、会话/任务 id、模型与提示版本”字段；`trace` 里的 `callId/toolCallId` 与审批人、审批时间写入操作日志（谁批的、批了什么参数摘要），不要把审批做成没留痕的弹窗。
- **工具结果按“观察”回传并限长**：工具返回结构化、可控长度的结果（长列表先汇总/分页），由本层统一的 `…[truncated]` 截断兜底；业务异常用 `AgentError` 语义抛出，让模型能读懂错误并自行纠正或转人工。

## 六、检查与验收

- 本层单测：`node --test ai-platform/G06_agent/tests/agent.test.mjs`（12 用例）
- 统一入口已登记：`检查全部.mjs` steps `G06 Agent与工具编排层内测试`。
- 依赖方向与内核纯性：`node governance/J03_rules/门禁/检查依赖方向.mjs`（统一入口自动覆盖本层）

## 七、完整性声明

- 覆盖 14 维；排除：完整 JSON Schema（`$ref`/`oneOf`/`anyOf`/`allOf`/`pattern`/`format`）、并行工具执行、流式 tool call 增量、进程/容器级沙箱、审批与会话持久化、多 Agent 协作与子图编排、真实外呼测试。
- 前提：`model.chat` 由调用方适配（推荐直接把 G03 `gateway.chat` 的返回值转成 `{content, toolCalls}`，或让适配函数返回 OpenAI 原始响应）；工具参数以模型输出为准，必须经 `registry.execute`（内置 `assertArgs`）校验，不得绕过直接调用 handler。
