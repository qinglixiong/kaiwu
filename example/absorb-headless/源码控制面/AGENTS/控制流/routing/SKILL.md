---
name: routing
description: 控制流形状·路由；输入有清晰类别、各类需要不同处理时加载，先分类再分发到专用流程。出处：Anthropic《Building Effective Agents》Routing。
---

# 控制流：路由（Routing）

## 形状

```text
输入 → [分类] → 类别 A 专用流程
                → 类别 B 专用流程
                → 类别 C 专用流程
```

## 何时用

- 输入有**清晰、可判定的类别**，不同类别确实需要不同的工具 / 提示 / 流程；
- 优化某一类的处理不会伤害另一类（Anthropic 的核心理由：混在一起优化会互相拖累）；
- 分类本身可以准确做出——LLM 分类或传统分类算法都行。

## 硬约束

- 分类不准就不要路由，先把类别定义清楚。
- 每个分支是专用流程，不是同一个通用提示换句话。
- 类别要互斥且穷尽；非本类输入有明确兜底（问一句或走通用链）。
- 不为"看起来专业"造类别——没有实测的分类收益，就保持单流程。

## 出处

Anthropic, *Building Effective Agents*（2024-12-19）— Workflow: Routing, "classifies an input and directs it to a specialized followup task… allows for separation of concerns."

## 自检

- 类别是怎么判定的？有没有误判例子？
- 各分支的处理是否真的不同，还是换了名字的同一套？
- 未知类别走哪条路？
