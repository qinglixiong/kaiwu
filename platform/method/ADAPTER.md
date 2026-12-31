# 适配说明：把 pstack 跑在当前环境里

`pstack/` 是 Cursor 生态的原样资产。本文件是唯一的适配层：**上游文件一律不改**，差异全部在这里说明。任何一步因为环境不具备而跳过，必须在待办清单里写 `skip: 原因`，不许静默省略。

## 为什么需要适配：操作者背景差异

这是所有适配的根据，其余各条都是它的推论。

| | 上游假设 | kaiwu 实际 |
|---|---|---|
| 操作者是谁 | 作者本人：前 Meta React Compiler 核心成员，能判断代码好坏 | 零代码背景的产品决策者，完全依赖 AI 开发，不读代码 |
| 何时用哪个技能 | 自己知道该敲 `/reframe`、`/sharpen`、`/interrogate` | 判断不了，只会说「弄对」「用上」「不对劲」 |
| 怎么知道做完了 | 自己看代码、自己跑、自己判断 | 只能看结果，没有判据就只能靠感觉 |
| 技术选择谁定 | 自己定 | 定不了，丢给他等于丢给不会做的人 |

由此产生三条硬补丁，写进 `kaiwu-mode`：

1. **`reframe` / `sharpen` 从手动命令改为信号触发**。四个信号命中即跑，不等人喊。
2. **每次开工必须产出完工定义与验收例子**。操作者没有别的办法判断「做完没有」，这是唯一可观察的判据。
3. **技术选择一律自己定，只回产品偏好与风险边界**。`sharpen` 原文第 15 行本来就是这条，但上游靠作者自觉，这里必须写成规则。

## 一、运行形态

| 上游设计 | 本环境落地 |
|---|---|
| 在 Cursor 里选 `/poteto-mode` 作为入口 | 用 `kaiwu-mode` 技能作为入口；触发词见其 `SKILL.md` |
| 插件市场安装，技能在 `~/.cursor/plugins/` | 原件 vendor 在 `platform/method/pstack/`；运行副本装到本机 `~/.doubao/agent_mode/workspace/.user_skills/` |
| 斜杠命令精确调用某个技能 | 自然语言触发：读 `pstack/skills/<名称>/SKILL.md`，等同于上游的斜杠调用 |
| 上游版本由插件市场更新 | 见 `pstack/UPSTREAM.md` 的升级步骤 |
| 上游 `poteto-mode` 作为 Custom Mode 常驻每一轮上下文 | 本环境无常驻模式；靠根 `AGENTS.md` 的固定动作兜底：每个非平凡任务开工先读 `kaiwu-mode/SKILL.md`，再按剧本路由 |
| 原则随插件常驻，开工即有 24 条索引 | 入口 SKILL.md 内联原则索引（名称 + 触发时机）；需要某条时再读 `pstack/skills/principle-*/SKILL.md` leaf，不一次性全读 |

## 二、逐项映射

### 0. 开工内核与信号触发

| 上游 | 本环境 | 状态 |
|---|---|---|
| `poteto-mode` 首条：首条消息复述目标与最小改动；开工持有原则索引 | `kaiwu-mode/SKILL.md` 开工三样（复述、Definition of Done、Specification by Example）+ 原则索引 | 可用，等价承接 |
| `/reframe`、`/sharpen` 由操作者手动敲 | 改为信号触发：模糊措辞、一话多义、陌生领域、「不对劲/没效果」四类命中即跑；入口未加载时，根 `AGENTS.md` 固定动作兜底要求先澄清 | 可用 |
| `worker.md` 授权协议：可逆直接做，只有四类不可逆停 | 沿用，被 kaiwu 授权边界收窄（见第三节） | 可用 |
| 生成的独立产品仓库无父级 AGENTS，方法本体不在产品仓 | 模板 `AGENTS.md.tpl` 目前承载方向推演；开工三样（复述/完工定义/验收例子）与模糊先澄清需在模板入口补齐 | 待补缺口 |

### 1. 子代理

| 上游 | 本环境 | 状态 |
|---|---|---|
| `Task` + `subagent_type: "poteto-agent"` | `create_agent(agent_type="OrganizerAgent")` | 部分可用：只允许这一种子代理类型，不能指定 `subagent_type`，也不能指定模型 |
| 每个子代理开工第一句读 `worker.md` 与入口技能全文 | 在 `subtask` 里明确写出这两个绝对路径，并要求先读 | 可用，但依赖派发者真的写进去 |
| `run_in_background: true` | Bash 的 `run_in_background` | 可用 |
| 按角色指定模型（`claude-opus-5-5-xhigh-fast` 等） | 一律继承当前会话模型 | 降级 |
| 多模型评审面板（Fable 5.2 / Opus 5.5 / Gemini 4） | 同一模型开多次**独立上下文**重跑，盲评选底座 | 降级，保留"独立裁判"语义，失去"不同盲区" |
| `poteto-agent` / `comment-sicko` 作为独立代理类型 | 作为"角色提示词"由主会话或子代理扮演 | 降级：同一模型扮演，独立性弱于真异构 |

`/correct` 与 `/no-comments` 在本环境的专属适配（上游原文不改）：

| 上游 | 本环境落地 |
|---|---|
| `/correct` 最后把「规则 → 执行者」表维护在 agent instruction file | 本环境已有唯一规则 owner，不另建表：仓库级写 `platform/governance/standards/implementation-rules.md` 对应条目的「验证」，目录级写对应目录 `AGENTS.md`；执行者优先复用 `npm run arch:check`（架构/契约/标记）与按需测试命令，不接 PR CI 自动门禁 |
| `/no-comments` 用 `Task(subagent_type: "comment-sicko")` 审当前 diff | 用本环境子代理工具并让它先读 `platform/method/pstack/agents/comment-sicko.md` 原文扮演（无子代理工具时主会话按该提示词逐条核对当前 diff） |
| `/no-comments` 第 5 步把约束编码成类型/lint 前 `Wait for interactive approval`（等操作者批准） | 操作者无代码背景，编码选择属技术决策（根 `AGENTS.md`「技术选择自己定」）：**in-scope、可逆的类型/测试/lint 编码由技术主控自行批准并直接编码后删注释，不停下等操作者**；上游的交互确认只保留给触碰产品行为/对外契约或超出 diff 范围的改动（按上游记 open work 不顺手扩 scope） |

### 2. 指挥与循环

| 上游 | 本环境 | 状态 |
|---|---|---|
| `/loop` 持续迭代 | 定时任务，或手动逐轮推进 | 部分可用 |
| 会话覆盖指令（"别停""我要睡了"） | 直接沿用：用户说了就持续做，直到交付或遇到四类必须停的事 | 可用 |
| `~/.cursor/rules/pstack-models.mdc` 常驻规则 | 不需要；模型固定继承会话 | 跳过 |

### 3. 驱动与验证

| 上游 | 本环境 | 状态 |
|---|---|---|
| `cursor-team-kit` 的 `control-ui` / `control-cli` | 本机 GUI 用 `omni_device_use`；Web 用 Playwright | 替代 |
| `create-verification-skill` 生成 `.cursor/skills/verify-<app>/` | 按需由该技能生成验证 Skill 并装到本机 skills 目录；仓库内不预置尚未生成的固定目录 | 可用（按需生成） |
| 前端资产的运行时验证 | 用资产自带 `tests/*.test.ts` 与当次改动配套的验证；不设常驻截图或证据台账 | 可用 |
| 形式化验证（TLA+，`statechart` 主路径） | **TLC 已实测可用**：java 24 + `tla2tools.jar` 1.7.4。jar 的 sha256 与 `statechart/scripts/run.ts` 里写死的校验值一致，最小规范跑出 5 states / 0 error / 4s。取 jar：`curl -fsSL -o /tmp/tla2tools.jar https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar`，跑法：`java -cp /tmp/tla2tools.jar tlc2.TLC -config <name>.cfg <name>.tla`。注意 pstack 脚本默认用 `mise` 装工具链，本机无 mise，需手动设 `TLA2TOOLS` 与 `JAVA` | 可用 |
| Lean 4 路径（`statechart/scripts/lean/`） | 需 Lean 4.34.1 + lake，本机均未安装 | 走这条写 `skip: 缺 Lean 4 运行时`；不下载（数百 MB，与当前需求不成比例） |
| `benchmark-checklist`、`explain-the-number` | 纯文本规则，直接用 | 可用 |

### 4. 交付

| 上游 | 本环境 | 状态 |
|---|---|---|
| `opening-a-pr`：窄 PR、六个固定小标题、正文 ≤40 行、证据外链 | 沿用；标题格式对齐 kaiwu 的提交规范 | 可用 |
| `shipping` / `autopilot-*`：独立验证后自下而上合入、一 PR 一 owner | 沿用流程；合入仍需遵守 kaiwu 的授权边界 | 可用 |
| `show-me-your-work`：决策账 `decisions.tsv` | 直接用；放在一次性工作区，不进主仓 | 可用 |
| Cursor Automations、`benny` 自动化包 | 不适用 | 不移植 |
| `ketchup` / `ketchup-video`（生成幻灯片视频） | 依赖 Cursor 的 `/visualize` | 跳过 |

## 三、权限边界（优先级高于上游）

上游 `worker.md` 的授权协议在本仓库仍然生效，但被 kaiwu 的授权边界**收窄**，取两者交集：

- 上游说"只有四件事必须停"：强推共享分支、部署、删数据、给外部人发消息。
- kaiwu 另外要求停下来确认的：生产部署、真实账户操作、付费资源创建、真实数据破坏、敏感权限提升、许可证或仓库可见性变更、不可逆删除迁移。
- 合并结论：**四件事 + kaiwu 那七类，其余一律自己做、并说明选了什么。**

## 四、明确不移植的部分

1. Cursor 的斜杠命令系统、Custom Mode 锁定、插件市场。
2. 云端 agent（Benny）、Automations。
3. 模型路由与预算档位。
4. Cursor 专有的 `/deslop`、`control-ui`、`control-cli`（改用本机 GUI 与 Playwright）。
