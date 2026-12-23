---
name: project-traits
description: 项目特性驱动的全层设计推演入口。先定项目特性画像（运行拓扑、载体、服务端与浏览器侧适配器组合、多源路由、身份权限、多租户、一致性与作业、外部集成、交付环境、运行支撑、呈现、AI、规模、合规），再由每个特性推断出受影响系统与层，叠加行业最优逐层给出设计决定与落地物。触发词：项目特性／特性画像／特性推演／按特性设计各层／这个项目是什么特性／特性影响哪些层／按项目特性检查。命中后先出画像、再查影响面、再逐层叠加行业最优；不把特性写成固定绑定，不按层清单平铺。
when: 新项目顶层设计；给平台加/改一个系统或层前判断影响面；用户说「按项目特性推演/设计所有层」「这个项目是什么特性」「按项目特性检查各层是否到位」时。
---

# 项目特性（project-traits）

> 一句话：**项目特性不是检查表，是设计输入**——特性画像定“这个项目是什么”，特性→层影响矩阵定“因此哪些层必须做出什么设计”，再叠加 `industry-best-practice` 定“每一层按行业最优该做成什么样”。

## 一、口径（先立住）

- **项目是主体，平台是能力库**：项目声明「项目特性画像」，平台各系统/层按画像被选用与裁剪；特性决定“哪些层要设计、要哪些端口与能力”，**不决定**具体实现选谁。
- **特性 ≠ 绑定**：特性只描述事实与需求（如拓扑=完整后端·分离；stores=primary(postgres) + cache）；实现选哪个适配器，由构建期兼容性判定 `实例 requires ⊆ 载体 provides` 咬合（见 `platform/contracts/D08_port/contracts/multi-source.md`、`platform/governance/J02_docs/多源数据架构对标标准.md`）。
- **特性 ≠ 检查清单**：本技能的主用法是**前向推演与设计**（特性 → 受影响层 → 每层必须回答的问题与落地物）；“检查模式”只是拿同一张矩阵反查到位情况。
- **叠加关系**：项目特性定“面与范围”→ `industry-best-practice`（`platform/governance/J04_skills/技能/industry-best-practice/SKILL.md` §零）定“每一面的行业最优形态”→ 决定 → 契约 / 实现 / 测试 / 门禁 / 文档。

## 二、14 个特性维度（封闭词表；完整影响面见 references）

| 编号 | 特性 | 取值（枚举） | 回答的问题 |
|---|---|---|---|
| PT-01 | 运行拓扑 | client-only / function / edge-function / full-integrated / full-separated | 有没有服务端、常驻还是请求级、前后端一体还是分离 |
| PT-02 | 载体 | 每环境 `{ kind: vm/container/paas/serverless/static-cdn/edge-network, platform, provides, limits, deployMode }` | 代码跑在哪、环境给什么、怎么发怎么回滚 |
| PT-03 | 服务端数据源组合 | `stores[] { name, kind: primary/cache/search/event/object/archive/replica, engine, routes }` | 多源实例、按集合路由、读写分离、租户键 |
| PT-04 | 浏览器侧数据源与离线 | local / remoteClient / queue / sync / conflict / cache | 离线、本地缓存、同步与冲突 |
| PT-05 | 身份与访问 | authProviders[] / mfa / session / tokens[] / permissions / audit | 谁登录、怎么登录、权限到哪、审计 |
| PT-06 | 多租户 | none / single / row-tenant / schema-per-tenant / db-per-tenant | 租户隔离级别 |
| PT-07 | 一致性与作业 | transaction / optimisticLock / idempotency / outbox / saga / scheduler | 事务、幂等、事件外发、后台任务 |
| PT-08 | 外部集成 | mail / objectStorage / sms / push / webhook / 第三方 API | 对外部服务的依赖 |
| PT-09 | 交付与环境 | environments / ci / releaseStrategy / rollback / iac / domain / backup / verify | 怎么构建、发布、验证、回滚、备份 |
| PT-10 | 运行支撑 | logging / requestId / traces / metrics / health / slo / featureFlags / i18n / resilience | 可观测、配置、开关、弹性 |
| PT-11 | 呈现与端 | surfaces / framework / rendering / design / i18n | 端、框架、CSR/SSR、设计资产 |
| PT-12 | AI（可选） | none / model-gateway / rag / agent / eval | 是否需要 AI 能力 |
| PT-13 | 规模与性能 | 数据量级 / 并发 / cache / search / readModel | 是否需要缓存、搜索、读模型 |
| PT-14 | 合规与许可 | pii / retention / auditRetention / licensePolicy / securityBaseline | 隐私、留存、许可底线 |

- 未声明的特性取 references「默认值」列的保守默认，并在画像里标 `unknown` 列为待澄清；**不许猜**。
- 本技能与 `references/特性到层影响矩阵.md` 是特性词表与「特性→层影响」的唯一承载（`platform/governance/J02_docs/承载点登记.json` 的 `skill.project-traits`）；增删特性或影响层只改这两处。

## 三、推演六步（正向设计）

0. **读**：本技能 → `references/特性到层影响矩阵.md` → `industry-best-practice/SKILL.md` §零。
1. **填画像**：按 PT-01…PT-14 填「项目特性画像」（模板在 references），每条标出处（用户口述 / 需求条目 / 上线要求）与 `unknown`。
2. **查影响面**：逐特性查矩阵，汇总出「受影响层清单」＝系统 + 层码 + 该层必须回答的问题 + 必须产出的落地物（契约 / 默认实现 / 测试 / 门禁 / 文档）。
3. **逐层叠加行业最优**：对每个受影响层给出「行业里这叫什么 → 我们照哪套 → 本项目现状 → 决定 → 落地物」。
4. **收口到落点**：
   - 顶层口径 → 契约（`contracts/D08_port`、`contracts/B07_contract`）与项目配置（`projects/<id>/project.json`）；
   - 组合校验 → 装配根 `platform/host/C05_composition_root`（provides / requires / 路由表 / 冲突早失败）；
   - 实现缺位 → 对应层目录（按层码归位，见软件目录）；
   - 验证 → 层目录单测 + `platform/quality/I03_test` 跨层测试 + 门禁（`platform/governance/J03_rules`）+ 测试矩阵。
5. **对账缺口**：矩阵要求而当前没有的 → 进执行卡或 `platform/governance/J02_docs/技术债台账.json`，不许静默缺；未命中特性的层写“不适用（原因）”，不补空壳。
6. **变更传播**：特性改了 → 重跑 1–5 给 diff（新增 / 失效的影响面），只动受影响层，契约 / 门禁 / 测试同轮同步。

## 四、检查模式（用户说「按项目特性检查各层」时）

| 特性编号·取值 | 应影响的层 | 要求（契约 / 实现 / 测试 / 门禁） | 是否到位 | 证据（路径或命令） | 缺口与修复动作 |
|---|---|---|---|---|---|

只报“没做到位”和“证据缺失”，不泛泛复述。

## 五、红线

- 不要把特性写成固定绑定（如「热铁盒 → 必须用 KV」）；对照 `platform/governance/J02_docs/多源数据架构对标标准.md`。
- **部署环境不属特性拍板**：是否买云服务器/云数据库、注册备案域名、证书与账号费用由部署阶段按实际环境决定，不写进特性画像的待拍板项。
- **默认载体不绑定**：当前 Web 项目默认首选热铁盒静态托管（`static`）；需要服务端能力再按矩阵切载体，换载体只改画像/装配/部署配置，不改业务页面与业务规则。
- **工程默认优先**：能按行业惯例与仓库事实推出的未声明项由工程默认先定并在画像标出处，只把产品范围、费用采购、外部事实核实升级给人。
- 不要按层清单平铺代替推演；顺序固定：画像 → 影响面 → 逐层。
- 不要为未命中的层补空壳（可选能力判空，调用方判空，不强制）。
- 未经画像的“默认全开”一律视为未知；用户是非技术决策者，用大白话给选项并说明影响。
- 行业词与标准名以 `industry-best-practice` 为准，不自创叫法。