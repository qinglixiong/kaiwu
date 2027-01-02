# 平台基础建设域（platform-foundation）

> 状态：in-progress · 本文件是平台基础建设八个领域的唯一总索引：领域清单、依赖顺序、当前进度。领域内事实归各领域自己的 README，本文件只导航。设立依据见 [ADR-20270102](../../decisions/adr/ADR-20270102-统一产品呈现架构与切换基准.md)。

## 八个领域

| 领域 | 职责一句话 | 目录 | 状态 |
|---|---|---|---|
| 前端资产（含七层） | 槽位、外壳、布局、主题、组件五个资产层 + 交互、响应式无障碍两个横切机制 | [frontend-assets](frontend-assets/README.md) | in-progress |
| 前端运行时 | 把资产装配成可运行的页面外壳与客户端 | [frontend-runtime](frontend-runtime/README.md) | 见领域 README |
| 适配器 | 后端存储、部署、宿主能力契约、外壳四类适配器位 | [adapters](adapters/README.md) | 见领域 README |
| 后端 | 领域核心与 Ports，不依赖具体框架与供应商 | [backend](backend/README.md) | 见领域 README |
| 应用运行时 | 应用形态装配（渲染形态 × 宿主 × 客户端 × 渲染框架的组合） | [application-runtime](application-runtime/README.md) | 见领域 README |
| 构建与发布 | 构建预设、类型生成、发布清单与版本策略 | [build-release](build-release/README.md) | 见领域 README |
| 部署与基础设施 | 部署消费侧、工作区与产品脚手架、部署记录可信性边界（部署适配器本身归适配器域） | [deployment-infrastructure](deployment-infrastructure/README.md) | 见领域 README |
| 平台治理 | ADR、标准、资产登记表、文档规则 | [platform-governance](platform-governance/README.md) | 见领域 README |

## 依赖顺序（不是施工顺序的替代品）

治理与登记表是全部领域的基线 → 前端资产 01→02→03 是硬依赖链，04 可与 02/03 并行，05 依赖 04，06/07 横切在 02–05 之上 → 前端运行时依赖前端资产 → 适配器与后端相互独立 → 应用运行时依赖前端运行时 + 适配器 → 构建发布与部署依赖前面全部。

并行划分、批次与封层判据写在 [frontend-assets/ROADMAP.md](frontend-assets/ROADMAP.md)。

## 当前进度

- 前端资产：七层全部 `in-progress`，`production-ready` 为零；缺什么逐层写在各自 `IMPLEMENTATION.md`。
- 其余七个领域本轮只建 README（职责与依赖），不展开设计。
- 文档防腐规则唯一 owner：[frontend-assets/QUALITY-STANDARDS.md](frontend-assets/QUALITY-STANDARDS.md)。
