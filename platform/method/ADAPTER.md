# 适配说明：把 pstack 跑在当前环境里

`pstack/` 是 Cursor 生态的原样资产。本文件是唯一的适配层：**上游文件一律不改**，差异全部在这里说明。任何一步因为环境不具备而跳过，必须在待办清单里写 `skip: 原因`，不许静默省略。

## 一、运行形态

| 上游设计 | 本环境落地 |
|---|---|
| 在 Cursor 里选 `/poteto-mode` 作为入口 | 用 `kaiwu-mode` 技能作为入口；触发词见其 `SKILL.md` |
| 插件市场安装，技能在 `~/.cursor/plugins/` | 原件 vendor 在 `platform/method/pstack/`；运行副本装到本机 `~/.doubao/agent_mode/workspace/.user_skills/` |
| 斜杠命令精确调用某个技能 | 自然语言触发：读 `pstack/skills/<名称>/SKILL.md`，等同于上游的斜杠调用 |
| 上游版本由插件市场更新 | 见 `pstack/UPSTREAM.md` 的升级步骤 |

## 二、逐项映射

### 1. 子代理

| 上游 | 本环境 | 状态 |
|---|---|---|
| `Task` + `subagent_type: "poteto-agent"` | `create_agent(agent_type="OrganizerAgent")` | 部分可用：只允许这一种子代理类型，不能指定 `subagent_type`，也不能指定模型 |
| 每个子代理开工第一句读 `worker.md` 与入口技能全文 | 在 `subtask` 里明确写出这两个绝对路径，并要求先读 | 可用，但依赖派发者真的写进去 |
| `run_in_background: true` | Bash 的 `run_in_background` | 可用 |
| 按角色指定模型（`claude-opus-5-5-xhigh-fast` 等） | 一律继承当前会话模型 | 降级 |
| 多模型评审面板（Fable 5.2 / Opus 5.5 / Gemini 4） | 同一模型开多次**独立上下文**重跑，盲评选底座 | 降级，保留"独立裁判"语义，失去"不同盲区" |
| `poteto-agent` / `comment-sicko` 作为独立代理类型 | 作为"角色提示词"由主会话或子代理扮演 | 降级：同一模型扮演，独立性弱于真异构 |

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
| `create-verification-skill` 生成 `.cursor/skills/verify-<app>/` | 生成到 `platform/method/verify-kaiwu/`，并装到本机 skills 目录 | 替代 |
| kaiwu 已有的 `platform/frontend/evidence` | 作为前端资产的运行时验证底座直接复用 | 可用 |
| 形式化验证（TLA+ / Lean 4，`statechart` 脚本） | 需要 Java（TLC）与 Lean 4.34.1 运行环境 | 未验证；不具备时写 `skip: 缺 TLA+/Lean 运行时` |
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
