# 平台目标态规范模型体系（platform/model）

本目录承载平台的 **Canonical Specification（规范模型 / PIM）** 与 **Realization（实现模型 / PSM）** 双层模型体系及引擎群。

## 核心分层原则（方案 B）

- **规范层（`meta.layer = 'specification'`）**：平台目标态的行业最优契约定义，独立按行业事实与标准设计，**不从现有代码抽共性、不被旧目录/字段约束**。节点 `status` 恒为 `'available'`（代表标准本身成立），`source.path` 只允许指向 `platform/model/` 或 `platform/public/contracts/`（规范文件），禁止指向实现源码目录。
- **实现层（`meta.layer = 'realization'`）**：现有组件绑定、路由、存储适配器、Profile、构建预设、部署目标等的真实投影。`meta.status` 如实标 `'available'`（已落地可用）或 `'reserved'`（预留结构位），通过 **`implements`** 边挂接对应规范节点。
- **关系纪律**：`implements` 是唯一允许的跨层关系且方向恒为 `实现 -> 规范`；其余 6 种关系（`composes`、`binds`、`requires`、`rendersWith`、`deploysTo`、`storesIn`）两端必须同层，并受 `RELATION_CONTRACTS` 组矩阵与无环校验约束。`RESERVED_REQUIREMENT` 禁止 available 实现依赖 reserved 实现。
- **规范向代码靠拢**：规范不因代码未做到而缩水。代码缺能力、接口缺契约、能力自报 `knownGaps` 等差距统一由 `evaluateConformance` 如实暴露为整改计划（`PlanItem[]`），绝不反向削减规范标准。

## 目录结构

| 目录 | 职责 |
|---|---|
| `shared/` | 元模型底座：`ModelRef`、`ModelMeta`、`ModelGraph`、7 种 `RelationKind`、`JSON Schema` 子集与运行时校验器、图不变量校验器（`assertValidModelGraph`）、节点构造器（`specNode` / `realizationNode`） |
| `frontend/` | 前端规范模型：DTCG 设计令牌、11 个 APG 对齐组件契约（propsSchema/events/states/aria/parts/tokenDependencies）、主题、12 槽位与外壳、页面模板、渲染框架；`ViewIrNode` 与 `vnodeToViewIr` 视图翻译中间表示；实现层为 `ComponentBinding`、`Renderer`、`ClientRuntime`、`ShellAdapter`、`ThemePackage`、`PageTemplatePackage` |
| `backend/` | 后端规范模型：`DataEntitySpec`（JSON Schema 行契约）、`MigrationSpec`（expand-contract 有序校验）、`StoragePortSpec`（基础 CRUD vs 事务+条件查询端口）、`ApiOperationSpec`（OpenAPI 风格操作契约）、`AuthzPolicySpec`（RBAC+ABAC）、`ExternalPortSpec`（含 `ai-model-gateway`）；实现层为 `StorageAdapter`、`HttpRoute`（区分业务 API 与资产传输）、`AccessControl` |
| `runtime/` | 运行与网络规范模型：`RenderPipelineSpec`（静态预渲染/请求时 SSR/纯客户端/流式岛屿正交特征）、`RuntimeTopologySpec`、`NetworkExposureSpec`（`reachability` 与 `hostingLocation` 正交解耦，开公网 ≠ 云厂商，公网强制 TLS 校验）、`DeploymentTargetSpec`；实现层为 `HostRuntime`、`DeploymentTarget`（含 `maturityLevel`）、`Release` |
| `composition/` | 组合规范模型：`ProjectArchetypeSpec`（6 类一等原型：全栈 Web、静态站、纯前端、边缘 API 服务、CLI、组件库）、`AppIntent`（用户可理解的业务意图输入）；实现层为 `ProfileRealization`（按 profileId 显式映射原型）与 `BuildPresetRealization` |
| `engine/` | 引擎群：`solveComposition`（约束求解形态推导，返回判别联合 `CompositionSelection` 与人话理由，预留实现显式报错不静默降级）；`evaluateConformance`（输出 `issues` 与机器可读 `plan: PlanItem[]`）；`codegen`（JSON Schema → TS 类型、Port → TS interface、组件契约测试骨架生成） |
| `graph.ts` / `learning-journey.ts` | `buildPlatformModelGraph(repoRoot)` 总装四域 spec+real 片段、幂等并入共址 `realizations.json` 声明（映射既有规范 PSM 节点、补齐 `implements` 边）并挂跨域同层边，过严格闭合校验；`projectLearningJourney` 从规范层推出小白 6 步主线并展示各规范的实现成熟度 |
| `registry/` | 配置切换解析与骨架生成：`switch.ts` 预检目标配置、受控清单与默认依赖锚点；`skeletons/` 生成 `.kaiwu/generated/` 下 8 个受控骨架模块（含各维度绑定阶段标注） |
| `context-slice/` | 上下文切片：按起点节点、深度与关系从模型图截取子图，输出给外部 AI 阅读的中文 Markdown 简报（纯函数） |
| `transform/` | 模型变更与迁移：比较模型图差异、生成迁移计划 `planModelTransformation`（`compatibility.ts` 提供 Schema 兼容四档分级） |
| `verification/` | 统一验证汇总：把 Schema、图不变量、侧车登记、存储 TCK、HTTP 探针等结果聚合为报告并映射修复项（`node.ts` 为执行器） |

## 模型层测试

模型域各测试均可直接用 Node 原生 TS 剥离运行：

```bash
node --test platform/model/shared/tests/meta-model.test.ts
node --test platform/model/frontend/tests/frontend-models.test.ts
node --test platform/model/backend/tests/backend-models.test.ts
node --test platform/model/runtime/tests/runtime-models.test.ts
node --test platform/model/composition/tests/composition-spec.test.ts
node --test platform/model/tests/platform-graph.test.ts
node --test platform/model/engine/tests/engine.test.ts
```

教学主线由服务端上下文工厂 `platform/app/context.ts` 统一调用 `buildPlatformModelGraph` + `projectLearningJourney` 预计算进 `AppContext.learningJourney`；资产中心 `platform/modules/assets/page.ts` 只消费 `ctx.learningJourney` 纯数据，保持页面模块浏览器安全（`?view=journey` 与默认总览互不干扰）。
