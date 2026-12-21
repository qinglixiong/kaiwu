---
name: evaluator-optimizer
description: 控制流形状·生成-评估循环；有清晰评估标准、迭代能带来可测改进时加载，生成方与评估方分离并带迭代上限。出处：Anthropic《Building Effective Agents》、Microsoft maker-checker。
---

# 控制流：生成-评估（Evaluator-optimizer）

## 形状

```text
输入 → [生成方] → 产物 → [评估方: 按标准判定] ─通过→ 输出
                          ↓不通过（附具体反馈）
                       回到生成方，直到上限
```

## 何时用

- 有**清晰的评估标准**，通过 / 失败能一致判定（Anthropic 的两个信号：人能给反馈且反馈明显能改进；LLM 能给这种反馈）；
- 迭代 refinement 能带来**可测**改进；
- 典型：代码生成后跑测试迭代、文案按清单打磨、翻译回译校验。

## 硬约束（Microsoft maker-checker 三条，缺一不可）

1. **清晰验收标准**：一致判定通过 / 失败，不是"我觉得行"；
2. **迭代上限**：循环有最大轮数，到了就停；
3. **明确兜底**：超限后是升级给人，还是带警告交付，事先写死。

**制作者 ≠ 检查者**（Microsoft / RBAD）：评估方只读产物与机器证据，**不看生成方的推理过程**——Cognition《Don't Build Multi-Agents》(2025-06) 指出共享完整 trace 会让评估被流畅措辞带偏，对抗性独立是有意设计。

## 出处

- Anthropic, *Building Effective Agents*（2024-12-19）— Workflow: Evaluator-optimizer.
- Microsoft, *AI Agent Orchestration Patterns* — maker-checker：clear acceptance criteria / iteration cap / defined fallback.
- Cognition, *Don't Build Multi-Agents*（Walden Yan, 2025-06）— 写操作单线程、只读子 Agent 是安全区。

## 自检

- 评估标准是否可机器判定？主观项有没有降到可观测现象？
- 迭代上限写在哪？超限时走哪条兜底？
- 评估方有没有读到生成方的思考过程？（有则违规）
