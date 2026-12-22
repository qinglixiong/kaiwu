<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# ai-platform · AI 能力

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/ai-platform` |
| Domain | governance-ai |
| Owner | `group:platform/ai-platform` |
| Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 数据管道、模型网关、提示上下文、RAG、Agent、推理、评测、训练 |

## 适用场景（whenToUse）

- 评估模型网关、提示上下文、RAG、Agent 编排、推理、评测或训练能力
- 实验性 AI 业务闭环

## 不适用场景（whenNotToUse）

- 新项目的稳定起步能力（尚未到 production）
- 要求兼容承诺的对外交付

## 示例（examples）

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：AI 能力七层运行部分仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `ai-platform/model-gateway` | 模型网关接口 | `ai-platform/G03_model_gateway/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/cross-cutting`（[cross-cutting](./cross-cutting.md)）
- 消费契约 `api:cross-cutting/observability`

## 被依赖（反向）

[host](./host.md)

## 归位层（9 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| G01 | G01 数据管道与采集层 | scaffold | experimental | `ai-platform/G01_data_pipeline` |
| G02 | G02 数据仓库与指标层 | scaffold | experimental | `ai-platform/G02_data_warehouse` |
| G03 | G03 模型接入层 | library | production | `ai-platform/G03_model_gateway` |
| G04 | G04 提示与上下文层 | library | production | `ai-platform/G04_prompt_context` |
| G05 | G05 检索增强层 | library | production | `ai-platform/G05_rag` |
| G06 | G06 Agent与工具编排层 | library | production | `ai-platform/G06_agent` |
| G07 | G07 模型托管与推理层 | library | production | `ai-platform/G07_inference` |
| G08 | G08 评测与护栏层 | library | production | `ai-platform/G08_evaluation` |
| G09 | G09 模型训练与微调层 | library | production | `ai-platform/G09_training` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
