<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# ai-platform · AI 能力（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/ai-platform` |
| 历史 Domain | governance-ai |
| 历史 Owner | `group:platform/ai-platform` |
| 历史 Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 数据管道、模型网关、提示上下文、RAG、Agent、推理、评测、训练 |

## 历史适用场景记录


## whenToUse

- 评估模型网关、提示上下文、RAG、Agent 编排、推理、评测或训练能力
- 实验性 AI 业务闭环

## whenNotToUse

- 新项目的稳定起步能力（尚未到 production）
- 要求兼容承诺的对外交付

## examples

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：AI 能力七层运行部分仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `ai-platform/model-gateway` | 模型网关接口 | `ai-platform/G03_model_gateway/src` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/cross-cutting`
- 消费历史契约 `api:cross-cutting/observability`

## 历史反向引用

`host`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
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

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
