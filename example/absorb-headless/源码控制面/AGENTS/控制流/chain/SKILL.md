---
name: chain
description: 控制流形状·链；任务能干净拆成固定子步时加载，上一步输出作下一步输入，步间用程序化检查门。出处：Anthropic《Building Effective Agents》Prompt chaining。
---

# 控制流：链（Prompt chaining）

## 形状

```text
输入 → 步1 → [门] → 步2 → [门] → … → 输出
```

## 何时用

- 任务能**干净、固定**地拆成若干子步，步与步之间的依赖事先可知；
- 目标是拿延迟换准确率：让每次 LLM 调用只做一件更简单的事；
- 需要把检查点插在中间，而不是等最后才发现跑偏（Anthropic 例子：先写大纲 → 检查大纲 → 再写正文）。

## 硬约束

- **门是程序化判定**，不是 LLM 说"看起来对"。门要能给出通过 / 失败 + 证据。
- 门失败就停在那一步，不带着坏输入往下走。
- 步数固定、可提前枚举；如果运行时才知道要几步，转 `编排`。
- 不要为了"流程完整"硬拆成链——能用一次调用做好的，就不要拆。

## 出处

Anthropic, *Building Effective Agents*（Schluntz & Zhang, 2024-12-19）— Workflow: Prompt chaining, "ideal for situations where the task can be easily and cleanly decomposed into fixed subtasks… trade off latency for higher accuracy."

## 自检

- 每一步的输入是否只来自上一步的输出和共享事实？
- 每个门是否有代码/命令判定，而不是主观意见？
- 有没有哪一步其实是"类别判断"，应该转 `路由`？
