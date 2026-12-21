---
name: orchestrator-workers
description: 控制流形状·编排；子任务运行时才知道、需动态拆分再汇总时加载。出处：Anthropic《Building Effective Agents》Orchestrator-workers。
---

# 控制流：编排（Orchestrator-workers）

## 形状

```text
输入 → [编排器] → 动态决定子任务 → worker₁ / worker₂ / … → [编排器汇总] → 输出
```

## 何时用

- 子任务的**数量和性质在运行时才能确定**（Anthropic 点名的典型：改代码时要改几个文件、每个文件改什么，事先说不准）；
- 需要中心调度做拆分、派发、补派、汇总。

## 硬约束

- 编排器**只拆和合，不亲自做**子任务的工作。
- worker 在干净上下文里跑，只返回**短结果**（Anthropic 生产实践：读很多资料的 worker 不能把编排器上下文塞爆）。
- 编排器发现缺口可补派 worker，但要有总预算上限（token / 轮数）。
- 与 `并行` 的区别：并行是**预定义**的拆分，编排是**运行时决定**的拆分——把能预先枚举的伪装成编排是浪费。

## 出处

Anthropic, *Building Effective Agents*（2024-12-19）— Workflow: Orchestrator-workers, "well-suited for complex tasks where you can't predict the subtasks needed."
Anthropic, *Built a multi-agent research system*（2025-06）— lead agent 规划并派 sub-agents，token 约 15×，token 花费解释约 80% 性能差异。

## 自检

- 子任务是否真的无法提前枚举？（能提前枚举就用并行）
- worker 返回的是短结果还是整段上下文？
- 总预算上限写在哪？
