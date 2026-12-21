# 控制流注册表（唯一事实源）

> 控制流 = 工作怎么组织，不是"谁来做"。所有条目来自一手资料；正文其它地方只引用本页，不复制清单。行业默认：**先用最简单方案，只在实测不够时才升级**（Anthropic《Building Effective Agents》Schluntz & Zhang 2024-12；OpenAI《A Practical Guide to Building Agents》2025；Microsoft《AI Agent Orchestration Patterns》）。

## 选择顺序（不可跳级）

```text
增强型 LLM → chain → routing → evaluator-optimizer → parallelization / orchestrator-workers → autonomous-loop（最后手段，带 guardrails）
```

**每一级只在前一级"实测不够"时才上**。不是按喜好挑，也不是一次全上。多 Agent 的代价是真实成本：Anthropic 多 Agent Research 系统耗约 15× 普通对话 token，token 花费解释了约 80% 的性能差异（Anthropic《Built a multi-agent research system》2025-06）。

## 各形状（形状名 → 何时用 → 硬约束）

| 形状 | 一手判据 | 硬约束 |
|---|---|---|
| `chain` prompt chaining | 任务能干净拆成固定子步，用延迟换准确率；每步之间可加程序化检查门（gate） | 门是代码判定，不是 LLM 说"看起来对" |
| `routing` routing | 输入有清晰类别，各类别需要不同处理；分类可由 LLM 或传统算法做 | 分类不准就别用；优化一类不能伤另一类 |
| `evaluator-optimizer` evaluator-optimizer | 有**清晰评估标准**，且迭代 refinement 能带来可测改进 | 必须满足 Microsoft maker-checker 三条：清晰验收标准、迭代上限、明确兜底（升级或带警告交付） |
| `parallelization` parallelization | 子任务相互独立（sectioning），或同一任务多次跑取共识（voting） | Cognition《Don't Build Multi-Agents》(Walden Yan 2025-06)：**写操作不并行**；只在只读 / 边界清晰时用 |
| `orchestrator-workers` orchestrator-workers | 子任务**运行时才知道**，由编排器动态拆分再汇总（ Anthropic 明确说编程任务常用） | 编排器只拆和合，不自己做；worker 返回短结果，不把上下文塞爆 |
| `autonomous-loop` agent loop | 路径无法提前枚举、步骤数不可预测、可接受更高延迟成本 | 必须有：最大迭代次数、人工检查点、沙箱 / guardrails（Anthropic 三原则） |

## 贯穿所有形状的硬规则

1. **制作者 ≠ 检查者**（Microsoft maker-checker / RBAD）：没有单元批准自己的产物。检查者只读产物与机器证据，**不看制作者的推理过程**——Cognition 指出"共享完整 trace"会让检查者被流畅措辞带偏；对抗性独立是有意设计。
2. **工具接口即 ACI**（Anthropic 三原则）：花在工具文档与测试上的投入，SWE-bench 实践中比调 prompt 更高。工具描述写清格式、边界、示例；格式杂活交给代码。
3. **透明性**：显式展示规划步骤，不藏黑盒。
4. **实测升级**：加一层必须有失效证据（哪次、什么症状、加了之后哪项指标变好），不写"以后可能用得上"。

## 与专业层的关系

控制流决定**何时、以什么形状调用**；`技能/` 里的每个 SKILL.md 是按需加载的专业知识包（目标 / 成功标准 / 自检 / 何时加载）。控制流不列专业清单，专业也不声明自己属于哪条固定流水线——加一个专业只需加一个文件，不改本页、不改任何文档。

## 反向自检

`node AGENTS/自检.mjs --selftest` 会注入已知故障（形状缺硬约束、专业缺自检、目录与注册表不一致等），确认守卫真的变红。
