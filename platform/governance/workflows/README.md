# Kaiwu AI 工作流与专业 Skills

本目录包含 Kaiwu 唯一研发生命周期、按需加载的专业 Skills 和少量可复用模板。它们是开发期知识，不是产品运行时依赖。

## 唯一生命周期

[统一 AI 研发、施工、验证与交付流程](统一AI研发施工验证与交付流程目标版.md) 是唯一端到端工作流。

AGENTS、加载协议和 Skills 不得复制或重新定义该生命周期。专项 Skill 只补充领域知识和验证方法。

## Skills 加载规则

- 只有任务触发时才加载对应 Skill。
- 只有遇到具体专业问题时才加载其 references。
- 不在会话开始时加载所有 Skills。
- Skill 只能规定自己的适用范围、专业检查和输出证据。
- 如果 Skill 与当前架构、标准或工作流冲突，以当前权威 owner 为准，并修正 Skill。

## 当前 Skill 入口

| Skill | 适用任务 |
|---|---|
| `governance-role` | 全局架构、治理和跨项目技术决策 |
| `implementation-review` | 评审方案、实现边界和长期维护性 |
| `industry-best-practice` | 重大决策需要外部标准或行业证据 |
| `parallel-delivery` | 任务确实需要多代理并行 |
| `project-traits` | 新产品或产品架构发生重大变化 |
| `design-system` | 共享 UI 组件、主题、token、shell 和无障碍行为 |
| `absorb-external-assets` | 评估和接入外部开源/商业资产 |
| `metric-and-gate-review` | 质量门禁和度量调整 |
| `performance-audit` | 有测量依据的性能审查 |

Skills 的存在不表示每个任务都必须经过它们。Skill 本体应简短；大型历史参考资料必须有明确用途和适用范围。
