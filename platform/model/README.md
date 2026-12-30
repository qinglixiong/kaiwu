# 平台目标态模型层（platform/model）

把平台目标态里前端、后端、运行云端与工程组合四方面建模成统一领域模型，并用一张 `ModelGraph` 关系图把模型之间的组合、绑定、实现、依赖关系表达成可校验的结构。

## 两条铁律

1. **单一事实源**：可用/保留状态、版本、参数契约等事实只从登记表、`manifest.json`、`profile.json`、`adapter.json` 与公开契约实时投影，模型文件不手抄状态副本；`SourceRef` 记录来源路径与选择器。
2. **纯 TypeScript 模型 + 纯函数引擎**：本层不 import React、Vue、DOM，也不含框架胶水；每个模型节点自带 `ModelRef`（`group/Kind/name`），跨模型关系只走七种 `ModelEdge`。

## 目录与领域（按 D1→D7 逐域推进）

| 分组（ModelGroup） | 目录 | 覆盖目标态方面 | 落地状态 |
|---|---|---|---|
| `shared` | `shared/` | 元模型底座：`ModelRef`、`ModelMeta`、`SourceRef`、七种 `RelationKind`、`ModelGraph` 组装查询与不变量校验 | 已建（D1） |
| `frontend` | `frontend/` | 令牌、主题、组件（`ComponentBinding` 子节点按真实绑定文件导出决定 available/reserved）、视图翻译/运行时、外壳与槽位、导航、页面模板、图标与原语、渲染框架/客户端运行时/渲染时机/外壳适配器 | 已建（D2） |
| `backend` | `backend/` | `storage-port` 可用端口 + 三个存储适配器（机制由源码 import 判定，implements 边连端口）；对象存储/身份/支付/邮件/队列/AI 模型六个 reserved 端口位（源自《目标架构》§6）；HTTP 路由模型（源码抽取）、AccessControl（本地匿名 available / RBAC reserved）、宿主能力画像、能力契约格式 | 已建（D3） |
| `runtime` | `runtime/` | HostRuntime（longRunning 投影自 HOST_RUNTIMES）、DeploymentTarget（区分云厂商 publicByDefault 与自有主机网络配置决定；保留位读 manifest maturity）、AppShape（组合表 + 宿主 composes 边）、Release（真实 release manifest 计数）、Environment（开放字符串环境标签契约） | 已建（D4） |
| `composition` | `composition/` | ProjectTemplate（按真实 templateRoot 去重）、Profile（8 份，非页面工程 renderMode 为 null）、BuildPreset（状态由源码导出判定）、AssetRegistry（真实 manifest 计数与保留统计）+ `CompositionSpec` 与 `runCompositionEngine`（直接读 ModelGraph 推导形态与冲突诊断） | 已建（D5） |
| 全图总装 | `index.ts` / `graph.ts` | `buildPlatformModelGraph(repoRoot, { specs? })` 合并四域片段、挂接跨域 `rendersWith`/`requires` 边并可选实例化 `CompositionSpec` 节点，`assertValidModelGraph` 严格闭合校验 | 已建（D6） |

D7（上层消费）：资产中心教学主线与组件多框架绑定都改为读取 `PlatformModelGraph` 的薄视图，不再各自手写第二套状态与规则。

## 关系动词（ModelEdge.relation）

`composes`（组合子模型）、`binds`（绑定到框架/实现适配）、`implements`（实现端口契约）、`requires`（运行必需依赖，不可指向 reserved）、`rendersWith`（渲染框架/时机搭配）、`deploysTo`（落到部署目标）、`storesIn`（数据落存储适配器）。允许起止领域见 `shared/types.ts` 的 `RELATION_CONTRACTS`。

## 按域测试

```bash
npm run test:one -- platform/model/shared/tests/meta-model.test.ts platform/model/frontend/tests/frontend-models.test.ts platform/model/backend/tests/backend-models.test.ts platform/model/runtime/tests/runtime-models.test.ts platform/model/composition/tests/composition-models.test.ts platform/model/tests/platform-graph.test.ts platform/model/tests/learning-journey.test.ts
```

## 上层消费：教学主线投影（D7a）

`learning-journey.ts` 的 `projectLearningJourney(graph)` 从 `PlatformModelGraph` 纯函数推出面向小白的 6 步开发主线（界面外观 → 页面骨架 → 交互与前端框架 → 数据与后端 → 运行位置与云端 → 打包发布），条目、可用/预留位计数与讲解文案全部来自图节点实时状态，不维护第二份手写资产事实。资产中心通过 `/assets?view=journey`（模块 `platform/modules/assets/journey-view.ts`）消费该投影，默认总览路由与原有 URL 参数保持不变。

## 组件双框架绑定消费模型（D7b）

11 个基础组件均具备 `src/bindings/react.ts` 与 `src/bindings/vue.ts` 真实薄绑定：核心状态机/视图函数只写一份，宿主文件只做 props/事件映射并分别通过共享 `toReact` / `toVue` 机械翻译为框架节点（不机械转写 TS 源码）。`ComponentBinding` 模型直接扫描 `src/bindings/*.ts` 的真实导出判定 `available`/`reserved`，代码补齐后模型与教学主线视图自动同步，无需手改模型文件。
