---
name: parallelization
description: 控制流形状·并行；子任务独立或需要多次投票时加载，分区块并行或同任务多跑取共识。出处：Anthropic《Building Effective Agents》、Cognition《Don't Build Multi-Agents》。
---

# 控制流：并行（Parallelization）

## 形状

```text
                 ┌→ 子任务 A ┐
输入 → 拆分 →    ├→ 子任务 B ┼→ 聚合 → 输出
                 └→ 子任务 C ┘
```

两种变体（Anthropic）：
- **Sectioning**：拆成独立子任务并行跑（例：一个实例处理用户请求，另一个筛违规内容）；
- **Voting**：同一任务跑多次取多样输出（例：多个不同提示审查同一份代码的漏洞）。

## 何时用

- 子任务**真正独立**，没有共享写操作；
- 需要多个视角 / 多次尝试来提高置信度（Anthropic：复杂任务里每个关注点单独一次调用，效果更好）。

## 硬约束

- **写操作不并行**（Cognition《Don't Build Multi-Agents》2025-06）：并行 Agent 各自持有片段上下文、做出互相冲突的隐含决定，写出来的东西无法组合。安全区是**只读 / 边界清晰**的工作。
- 聚合规则事先写死（投票阈值、合并去重规则），不是临时揉。
- 子任务之间需要互相看产物时，转 `链` 或 `编排`。

## 出处

- Anthropic, *Building Effective Agents*（2024-12-19）— Workflow: Parallelization（sectioning / voting）.
- Cognition, *Don't Build Multi-Agents*（Walden Yan, 2025-06）— 并行写脆弱；只读子 Agent 是安全区（如 Claude Code sub-agents）。

## 自检

- 每个分支是否只读，或写的是完全不重叠的文件？
- 聚合规则是否可判定？
- 是否有分支其实依赖另一分支的输出？（有则不该并行）
