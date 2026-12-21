---
name: autonomous-loop
description: 控制流形状·自主 Agent；路径无法提前枚举、步骤数不可预测时的最后手段，必须带最大迭代、人工检查点与沙箱。出处：Anthropic《Building Effective Agents》Agents。
---

# 控制流：自主（Agent loop）

## 形状

```text
目标 → [思考下一步] → [调工具] → [观察结果] → 循环 → 停止条件 / 请求人工输入
```

## 何时用（ Anthropic 的三条同时满足才用）

- 任务开放，执行路径**无法提前枚举**；
- 工具组合方式不确定，需要运行时决策；
- 能接受更高延迟与成本。

Anthropic 给的典型价值场景：客户支持（要查数据、要执行动作、成功可衡量）、coding（有自动化测试、能按结果迭代、输出质量可衡量）。

## 硬约束

- **最大迭代次数**；
- **人工检查点**（高风险动作前停下来）；
- **沙箱 / guardrails**；
- 透明性：显式展示规划步骤，不把 Agent 做成黑盒（Anthropic 三原则之二）；
- 能用工作流（链/路由/生成评估）解决的，不要用自主 Agent——它更贵、错误会复合。

## 出处

Anthropic, *Building Effective Agents*（2024-12-19）— Agents, "only when we cannot predict the number of steps"; three principles: simplicity / transparency / carefully crafted ACI.
Anthropic 三原则之三：ACI（agent-computer interface）要和 HCI 一样认真打磨——SWE-bench 经验里，优化工具比调 prompt 收益更高。

## 自检

- 路径真的无法枚举吗？还是我没想清楚？
- 三个 guardrails 是否都写在具体配置里？
- 是否有一个明确的成功判定，而不是"跑到差不多为止"？
