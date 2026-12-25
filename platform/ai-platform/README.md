<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# ai-platform · AI 能力

> 数据管道、模型网关、提示上下文、RAG、Agent、推理、评测、训练

| 栏 | 内容 |
|---|---|
| System | `ai-platform` |
| Domain | governance-ai |
| Owner | `group:platform/ai-platform` |
| Lifecycle | experimental |
| 版本 | 0.1.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 9 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `ai-platform`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **稳定性提示**：本系统 lifecycle=experimental，属于实验性能力，不是稳定可选；新项目默认不选用，须显式评估后再声明。
- **代码入口**：本系统不提供 `#platform/ai-platform` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 评估模型网关、提示上下文、RAG、Agent 编排、推理、评测或训练能力
- 实验性 AI 业务闭环

## 示例

- `projects/crud-kit`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `ai-platform/model-gateway` | 模型网关接口 | `ai-platform/G03_model_gateway/src` |

## 消费契约（consumesApis）

- `api:cross-cutting/observability`

## 依赖系统（dependsOn）

- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）
- `system:kaiwu/cross-cutting`（[cross-cutting](../cross-cutting/README.md)）

## 被依赖（反向）

[host](../host/README.md)

## 归位组件（9 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| G01 | G01 数据管道与采集层 | scaffold | experimental | `ai-platform/G01_data_pipeline` | [README](./G01_data_pipeline/README.md) |
| G02 | G02 数据仓库与指标层 | scaffold | experimental | `ai-platform/G02_data_warehouse` | [README](./G02_data_warehouse/README.md) |
| G03 | G03 模型接入层 | library | production | `ai-platform/G03_model_gateway` | [README](./G03_model_gateway/README.md) |
| G04 | G04 提示与上下文层 | library | production | `ai-platform/G04_prompt_context` | [README](./G04_prompt_context/README.md) |
| G05 | G05 检索增强层 | library | production | `ai-platform/G05_rag` | [README](./G05_rag/README.md) |
| G06 | G06 Agent与工具编排层 | library | production | `ai-platform/G06_agent` | [README](./G06_agent/README.md) |
| G07 | G07 模型托管与推理层 | library | production | `ai-platform/G07_inference` | [README](./G07_inference/README.md) |
| G08 | G08 评测与护栏层 | library | production | `ai-platform/G08_evaluation` | [README](./G08_evaluation/README.md) |
| G09 | G09 模型训练与微调层 | library | production | `ai-platform/G09_training` | [README](./G09_training/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/ai-platform.md)
