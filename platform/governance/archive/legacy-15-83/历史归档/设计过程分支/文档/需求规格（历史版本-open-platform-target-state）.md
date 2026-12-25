# 开物底座 · 需求规格（能力需求清单）

> J01 需求锚的规格展开页：一条能力一个编号，编号不复用；新能力先在本表立条目再开执行卡，每张卡收尾回来改状态。
> 口径：`governance/J02_docs/活文档地图.md`（底座侧落点）、`governance/J02_docs/adr/ADR-0042-活文档机制与生成门禁.md`。
> 状态词：待开发 / 进行中 / 已完成。

| 编号 | 能力需求 | 验收现象（可机器跑或肉眼判断） | 状态 |
|---|---|---|---|
| RB-01 | 统一装配与项目层：一项目一目录，统一开发服务自动发现全部项目 | `node 启动.mjs` 托管 projects/ 全部项目，`/healthz` 返回项目清单与仓库根 | 已完成 |
| RB-02 | 六边形 10 个层码环位组、83 个层组件分层与依赖方向 | 跨层只能经 `#层码` 别名，违规门禁红；层表口径一致门禁绿 | 已完成 |
| RB-03 | 层内结构与 AI 接入标准 | 每层有层卡与层内结构标准，数据与生成物字节一致 | 已完成 |
| RB-04 | 权限内核与角色、菜单、数据范围 | 权限判定单测绿；无权限请求返回 403 | 已完成 |
| RB-05 | 多源持久化：一个应用可挂多种存储并存，业务零改动 | `node --test projects/storefront/tests/backend-switch.test.mjs`：同一 storefront 在 `file`/`sqlite` 下业务结果快照逐项一致，业务代码零改动；E04 契约测试绿 | 已完成 |
| RB-06 | 业务装配套：资源契约驱动的 CRUD | crud-kit 试点端到端测试绿 | 已完成 |
| RB-07 | 设计系统、组件标准与唯一源 | 手写按钮与表格零容忍门禁绿；组件展台与清单一致 | 已完成 |
| RB-08 | 验收台：单一派生站点、文档树/目录树/生成视图与发布链路 | 验收台产物一致、发布预检与负例测试绿 | 已完成 |
| RB-09 | 治理机器：承载点登记、规则追溯、统一门禁入口 | `node quality/J06_scripts/脚本/检查全部.mjs` 全绿 | 已完成 |
| RB-10 | 活文档机制：文档四形态、契约生成参考文档、收尾同步 | 带 `docs/` 项目的骨架、契约与动作、生成物一致门禁绿 | 已完成 |
| RB-11 | 起新项目黄金路径与启动度量：一条命令产出最小可跑骨架并埋点 | `node 启动.mjs new <id> [标题]` 产出合规最小项目（页面可访问、业务动作可写盘）；模板不含裸错误并满足项目层门禁，单测 `platform/host/C05_composition_root/tests/scaffold-golden-path.test.mjs` 绿；`.local/metrics/start-project.jsonl` 记录耗时与平台层改动行数 | 已完成 |
| RB-12 | 跨端响应式唯一契约、设置中心全量对标与内化分轨 | 决策见 `platform/governance/J02_docs/adr/ADR-0056-跨端响应式唯一契约设置中心全量对标与内化分轨.md`；设计系统层内结构、令牌与主题门禁全绿 | 已完成 |
| RB-13 | 性能提示词与性能审查：计算位置决策、性能审查与宿主首次基线 | 技能 `platform/governance/J04_skills/技能/性能审查/SKILL.md` 可按触发词加载；性能审查与技术债台账 TD-0021 对齐 | 已完成 |
| RB-14 | 项目特性库与六步选择卡：16 维原子特性、特性到层影响矩阵与平台能力清单 | `platform/governance/J04_skills/技能/项目特性/references/特性库.md` 与 `platform/governance/J04_skills/技能/项目特性/references/新项目接入与平台能力清单.md` 可用；`检查测试矩阵.mjs` 与 PT 特性映射绿 | 已完成 |
| RB-15 | 运行可移植性与能力阶梯 G0–G6：语义内核与运行实现分离、换挡 diff 归零 | `platform/contracts/D08_port/contracts/runtime-portability.md` 为正本；`platform/governance/J03_rules/门禁/检查换挡diff.mjs` 与 `检查可移植红线.mjs` 绿；契约测试 `platform/contracts/D08_port/tests/runtime-portability-contract.test.mjs` 绿 | 已完成 |
| RB-16 | 信任模型匹配与风险告知：本机权限一等合法、降级实现优先、凭据只告知不阻断 | `platform/contracts/D08_port/contracts/security-projection.md` 为正本；契约测试 `platform/contracts/D08_port/tests/security-projection-contract.test.mjs` 绿 | 已完成 |
| RB-17 | 开发契约 v1 十二条、4 份 Schema 与投影/分析/一致性/探针工具 | 正本 `platform/contracts/D08_port/contracts/development-contract.md`；工具 `platform/delivery/I01_build/tools/project.mjs`、`portability-analyze.mjs`、`adapter-conformance.mjs`、`profile-probe.mjs`；测试 `platform/delivery/I01_build/tools/tests/development-contract.test.mjs` 与 R-PORT-02 步骤全绿 | 已完成 |
| RB-18 | 工程治理域文档落点收口：根目录不设控制面目录、隐藏目录不存口径草稿 | `platform/governance/J03_rules/门禁/检查发布链路.mjs`（禁根 `AGENTS/` 目录）与 `platform/governance/J03_rules/门禁/检查文档.mjs`（隐藏草稿守卫）正负例自测通过 | 已完成 |

| RB-19 | 壳内局部导航与首屏稳定：三壳共享局部导航协议、首帧恢复与静态资源协商缓存 | `host/C05_composition_root/tests/partial-navigation.test.mjs` 与壳契约测试绿；真实浏览器验收三壳点击无整页刷新、首帧无主题/侧栏跳动、滚动/历史恢复；ADR-0061 / R-DS-28 | 已完成 |
| RB-20 | 平台资产三级封顶组织轴与设计资产竖切试点：前端桶→种类（组件/令牌/主题/壳/绑定/图标）→能力包，一组件一包竖切，dialog 双实现收敛为控制器协议一套 | 设计资产迁 `platform/frontend/`，组件包内核/契约/外观/测试同包；结构门禁按新形状改写后全量 `node quality/J06_scripts/脚本/检查全部.mjs` 绿＋组件一致性/端到端/backend-switch 安全网绿；ADR-0062 / 台账第 10/11/12 条 | 进行中 |
| RB-21 | 壳能力底线全量统一：每壳提供全部槽位+能力（console 并集），壳=全量能力引擎+不同外观，删能力协商机器，retiehe 补全量，防膨胀护栏 | 三壳多壳 parity 测试绿、换壳纯外观无缺能力；shell-contract 无 requiredFeatures/预检/降级协商字段；retiehe 参考基线对账绿；ADR-0053/0054 修订 / 台账第 14 条 | 待开发 |

## 更新规则

- 新能力：先在表里加一行（编号取下一个 RB 号），再开执行卡；执行卡的范围栏引用编号。
- 收尾：按交付与复盘流程第五问，把对应行状态改成 已完成 并写清可复跑的验收证据。
- 退役：不改写历史行，追加一行说明被哪条替代；同一能力只保留一行。
| RB-22 | 开物开放平台定位与生态目标：面向外部开发者的开放式商业软件生产平台 | 产品锚、ADR-0064 与目标态规划一致；外部开发者可理解平台边界与演进路线 | 进行中 |
| RB-23 | 项目自治 CI 与交付闭环 | 每个正式项目独立 build/check/test/start smoke；干净迁出验证；CI 全绿且无降级断言 | 待开发 |
| RB-24 | 能力包契约与分发 | 能力包有 manifest/版本/摘要/许可证/兼容范围；支持安装、差异审查升级、锁定与安全卸载 | 待开发 |
| RB-25 | 项目模板与生产工具 | 最小 Web、会员/管理后台模板可生成并独立运行；工具仅开发期辅助 | 待开发 |
| RB-26 | 部署运营、数据恢复与成本可迁移 | 至少一个参考项目完成部署、备份恢复、回滚、成本告警及非单一供应商迁移验证 | 待开发 |
| RB-27 | 开源社区与第三方扩展治理 | 外部开发者可按公开指南创建项目、发布能力包、提交贡献；许可/安全/兼容策略透明 | 待开发 |
| RB-28 | AI 业务服务可选接入边界 | AI API 仅为项目可选服务；服务端密钥、供应商适配、限流、预算、失败降级有明确契约；真实业务触发后实施 | 待开发（按需触发） |
