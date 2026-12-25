<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# ai-platform · AI 能力（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 数据管道、模型网关、提示上下文、RAG、Agent、推理、评测、训练

| 栏 | 内容 |
|---|---|
| 历史 System | `ai-platform` |
| 历史 Domain | governance-ai |
| 历史 Owner | `group:platform/ai-platform` |
| 历史 Lifecycle | experimental |
| 版本 | 0.1.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 9 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#层码` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 评估模型网关、提示上下文、RAG、Agent 编排、推理、评测或训练能力
- 实验性 AI 业务闭环

## 历史示例

- `projects/crud-kit`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `ai-platform/model-gateway` | 模型网关接口 | `ai-platform/G03_model_gateway/src` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/cross-cutting`
- `api:cross-cutting/observability`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| G01 | G01 数据管道与采集层 | scaffold | experimental | `ai-platform/G01_data_pipeline` | [README](./G01_data_pipeline/README.md) |
| G02 | G02 数据仓库与指标层 | scaffold | experimental | `ai-platform/G02_data_warehouse` | [README](./G02_data_warehouse/README.md) |
| G03 | G03 模型接入层 | library | production | `ai-platform/G03_model_gateway` | [README](./G03_model_gateway/README.md) |
| G04 | G04 提示与上下文层 | library | production | `ai-platform/G04_prompt_context` | [README](./G04_prompt_context/README.md) |
| G05 | G05 检索增强层 | library | production | `ai-platform/G05_rag` | [README](./G05_rag/README.md) |
| G06 | G06 Agent与工具编排层 | library | production | `ai-platform/G06_agent` | [README](./G06_agent/README.md) |
| G07 | G07 模型托管与推理层 | library | production | `ai-platform/G07_inference` | [README](./G07_inference/README.md) |
| G08 | G08 评测与护栏层 | library | production | `ai-platform/G08_evaluation` | [README](./G08_evaluation/README.md) |
| G09 | G09 模型训练与微调层 | library | production | `ai-platform/G09_training` | [README](./G09_training/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/ai-platform.md)
