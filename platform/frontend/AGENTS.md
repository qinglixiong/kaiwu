# Kaiwu frontend — 前端资产层索引与目录规则

> 先读[根 AGENTS.md](../../AGENTS.md) 与[平台指引](../AGENTS.md)；本文件既是本目录增量规则的唯一正文，也是前端资产六层的索引入口。每层细节只写在对应 ADR 与契约里，这里每层只留一行目标效果。

## 前端资产六层（按依赖排序）

| 层 | 目标效果（一句话） | 归属目录 | owner 契约 | 校验（按需手动） | 成熟度 | 文档指针 |
|---|---|---|---|---|---|---|
| 1 Slot & Capability | 产品只声明能力与承载需求、平台决定放哪；16 槽字典全局唯一，外壳与产品都不得自造槽位 | `public/contracts/shell-slots`、`public/contracts/capability-contract` | `shell-slots/src/index.ts` | `node platform/tools/check-shell-assets.ts` | in-progress（最接近封层） | ADR-20261229-固定语义槽位与布局区域绑定、ADR-20270102 §A②③④ §B |
| 2 Shell | 同一产品换外壳，页面/路由/数据/权限不变，只换组织方式 | `frontend/shells/forms/region-*`、`frontend/shells/implementations/partition` | `public/contracts/shell-layout` | 同上 | in-progress（六族同骨架，结构差异待做） | ADR-20270102 §B §G、`implementations/partition/README.md` |
| 3 Layout | 同一外壳在不同视口与密度下，几何由求值器一次算出、DOM 接结果、CSS 不再算第二套 | `public/contracts/layout-tracks`、`public/contracts/shell-layout`、`partition/src/evaluation.ts` | `shell-layout/src/index.ts`、`layout-tracks` | 同上 + 逐元素越界体检 | in-progress（密度与档位语义混淆） | ADR-20270102 §B §E、`partition/README.md` |
| 4 Theme & Token | 任意主题 × 任意外壳 × 明暗两态都成立，视觉全走令牌、结构不由主题决定 | `frontend/tokens/*`（theme 契约待建） | `tokens/cockpit-tokens/contract.d.ts` | `npm run tokens:check` | in-progress 偏早（无 theme 契约、暗色材质钉死 cockpit-dark） | ADR-20270102 §A⑦⑧、`governance/standards/设计系统与组件标准.md` |
| 5 Component | 任意组件在外壳 × 主题 × 密度 × 断点四维下契约一致 | `frontend/components`（实际 12 个）、`frontend/primitives` | 各包 `contract.d.ts` | `npm run contracts:check`、`npm run typecheck` | in-progress（23 处硬编码 px、无交互安全尺寸令牌） | 设计系统与组件标准 §1 §7、ADR-20261230-无头核心与真实框架绑定架构 |
| 6 Presentation Runtime | 外壳/布局/主题/明暗/密度这套呈现配置可原子切换，预览与正式运行同源 | `app/renderers`、`app/clients`、`app/hosts`、`app/shell-adapters`、`app/showcase` | `app/types.ts`（`ShellLayoutBinding`） | `node platform/tools/check-shell-assets.ts`（6 族 / 87 组合） | in-progress；**运行时切换未开始** | ADR-20261230-应用装配契约、ADR-20270102 §D §F |

成熟度三档写在 `platform/governance/standards/资产版本清单.json` 的 `maturity` 列（词汇与 `available`/`reserved` 同一套）：`research` 只做调研、不参与解析；`in-progress` 可预览可测、**产品不得依赖**；`production-ready` 才允许被消费侧解析。平台自身装配作为 owner 不受此限；当前 0 条 `production-ready`，如实标注。

并行边界：1→2→3 是硬依赖链，不许跳层施工；4 与 2/3 可并行（主题不绑外壳）；5 依赖 4；6 依赖前面全部。批 0 基座与行业候选调研可立即并行。

## 目录规则

- 改这里前先读 `platform/frontend/README.md` 与 `platform/governance/standards/设计系统与组件标准.md`（§0 平台底座优先：新增能力/资产先判底座是否已覆盖，有则消费、不得自造第二份；防组件私藏状态机与样板内联覆盖）。
- 每个能力包必须保留：`README.md`、`manifest.json`、`version.json`、`contract.d.ts`（或等价公开契约）、`tests/`；版本多处一致（含 `.capability.json`）。
- 包之间只通过公开契约协作；不得 import 另一个包的 `src/` 私有实现。删除任一包后平台桶内其它包必须零引用。
- Theme 与 Layout/Shell 正交：主题只改语义 token 映射，不改组件行为、状态机或业务数据；组件不复制主题色值/间距。
- 组件保持 headless：状态、props、事件、无障碍语义是契约；宿主差异放 binding，不放业务逻辑。
- 不为了目录整齐新增包或拆包；新包必须有真实消费者与独立演进价值。
- 需要验证时按需手动运行：`node platform/tools/typecheck.ts`、受影响的前端测试（`npm run test:scope` / `npm run test:one <文件>`）、`node platform/tools/check-capabilities.ts`；不是每次改完的默认步骤。
- 新增品类（一类交互问题的标准解）先登记 `platform/governance/standards/品类目录.json` 并补标准 §8 的收口/放开/门槛，再到样板间挂真实 views；不在品类页另造预览。
