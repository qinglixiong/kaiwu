# 阶段 A · 远端事实与规划冲突审查

> 依据：《开物整体架构纠偏与下一阶段建设总施工令》§12 阶段 A（文件位于 `plan/overall-architecture-realignment` 分支）。
> 施工基线：`main` @ `f2eaae8f896b83d2291ca59b6b226039eaa7781d`（2026-12-25）。施工分支：`work/architecture-realignment`（从最新 `main` 创建，未改动 `main`、未合并/编辑任何 PR）。
> 证据等级：**E0** 本次机器命令输出；**E1** git/API 远端事实；**E2** 源码实际引用；**E3** 文档陈述（只解释意图，不证明当前状态）。

## 一、远端事实基线

| 项目 | 实测结果 | 证据 |
|---|---|---|
| 默认分支 / HEAD | `origin/main` = `f2eaae8f896b83d2291ca59b6b226039eaa7781d`（`fix: 修复干净检出下 L1 局部验证的两处误报与失效引用`） | E1 `git fetch origin --prune` / `git rev-parse origin/main` |
| 施工令分支 | `origin/plan/overall-architecture-realignment` = `74d5210`（父提交即 `f2eaae8`，仅新增施工令 347 行） | E1 `git log origin/main..origin/plan/overall-architecture-realignment` |
| 仓库可见性 / 许可证 | `public` / `AGPL-3.0`（`LICENSE` 全文 661 行；`NOTICE`、`CONTRIBUTING.md` 双许可条款） | E1 GitHub REST `/repos/qinglixiong/kaiwu`；E2 `LICENSE:1-2` |
| 本地基线 L1 | `node kaiwu.mjs check` → `8/8 项（L1-local）`，退出码 0，4.4s | E0 |
| 能力目录守卫 | `18 条资产 / 7 个项目 / 19 个已安装副本`，退出码 0 | E0 `node platform/tools/check-gate.mjs` |

## 二、分支 / PR 关系表

| 分支 | HEAD SHA | PR | 状态 | 与 `main` 的关系 |
|---|---|---|---|---|
| `main` | `f2eaae8` | — | 默认分支，未改动 | 施工起点 |
| `plan/overall-architecture-realignment` | `74d5210` | 无 | 仅含施工令文件 | 直接基于 `f2eaae8`，+1 提交 |
| `plan/open-platform-target-state` | `afd1787` | [#1](https://github.com/qinglixiong/kaiwu/pull/1) | **OPEN**（最晚更新 2026-12-25T14:23Z） | 与 `main` 在 `e47ce5c` 分叉，双方各 16 提交；含 `ADR-0064`、S84–S89、B0–B9 与总执行书；`main` 的 ADR-0065–0068 在该分支不存在 |
| `fix/b0-1-pr-checks-edited-trigger` | — | [#2](https://github.com/qinglixiong/kaiwu/pull/2) | CLOSED | 改动已进入 `main`（`049ada2`） |
| `audit/m1-m3-ai-efficiency-baseline` | `ee28dd1` | [#3](https://github.com/qinglixiong/kaiwu/pull/3) | CLOSED | 远端分支已删除，成果已进入 `main`（`7089dbf`、`ee28dd1`） |
| `work/architecture-realignment` | 本次施工 | 待开 | 施工分支 | 基于 `f2eaae8`，不触碰上述 PR |

> PR #1 与 `main` 的 `git diff --stat origin/main..origin/plan/open-platform-target-state` 为 `459 files changed, 6648 insertions(+), 23438 deletions(-)`，原因是共同祖先为 `e47ce5c`；不能直接当作“16 个提交的净变更”判读。按施工安全边界，**不合并、不关闭、不编辑 PR #1**，也不回退 `main`。

## 三、规划冲突清单（登记待首席架构师最终裁决）

冲突处置口径：本轮施工以《总施工令》为当前最高权威（加载协议 §四「用户本轮明确口径」优先）；以下冲突只登记、不擅自删改历史 ADR 或 PR 分支。旧规划文件保持原状，供首席架构师逐条裁决；裁决前不得把 ADR-0065/PR #1 作为施工依据。

| ID | 冲突双方（证据） | 性质 | 本轮施工处置 |
|---|---|---|---|
| C-01 | `main` `ADR-0065-AI开发效率优先的全仓库目标架构基线.md:3,9,121`（proposed，禁合并 PR #1）vs PR #1 `ADR-0064-开物开放平台定位与AI业务接入边界.md:3`（accepted 但未合入 main） | 两套目标架构 / ADR 编号占用 | 登记；本轮以总施工令为准立 `ADR-0069`（proposed，待首席架构师裁决）作为施工目标候选正本，不改写 0064/0065，不改 PR #1 |
| C-02 | `承载点登记.json:452-457` `migration.target-state` owner `目标态与全链条迁移规划.md`（main 16 条纯资产口径）vs PR #1 同 id 改为开放平台 P0–P5 + B0–B9 | 同一承载点两份互斥正文 | 登记；不修改旧 owner；新权威架构另立 carrier `architecture.realignment` |
| C-03 | `ADR-0066:17-30`（派生站点采纳 A 退役）、`承载点登记.json:286-291`、`检查验收台.mjs` vs PR #1 恢复派生生成器与整目录上传发布链 | 已生效裁决 vs 分支回退 | 登记；本轮继续遵守 `main` 已生效的 ADR-0066，CI 不恢复上传 |
| C-04 | PR #1 改写 `ADR-0037:16-17`、`ADR-0046`、`ADR-0063` vs `adr/README.md:3`「成文后不改写」 | ADR 不可改写纪律 | 登记；本轮不触碰 PR #1 |
| C-05 | PR #1 总执行书「不是施工授权」vs `S89:25-26`「视为本轮 B0 开工授权」vs `AI架构建设任务台账.md:40`「PR #1 不合并/不编辑/不转 Ready」 | 授权口径互斥 | 登记；本轮只依据用户本轮指令与总施工令施工 |
| C-06 | `main` M1–M8（`AI架构建设任务台账.md:24-36`）vs PR #1 B0–B9 + M0–M6 + P0–P5 vs `全仓库事实审计报告-M1.md:112` 自认 AI-08「多套计划并行」 | 阶段编号三套并行 | 登记；本轮按总施工令 §12 阶段 A–H 推进，沿用 main 的 M 台账为历史账 |
| C-07 | `AI架构建设任务台账.md:35,40-43`、`工程治理与质量门重构-M7.md:4,46-57` 仍写「待裁决 ADR-0066 / 3 条派生门禁保持红」vs `ADR-0066` 已 accepted、`80d5f28` 已落地 | 过时陈述 | 本轮按事实纠偏过时语句（不改历史 ADR） |
| C-08 | `AI高效开发工作流.md:78`「未做：其余 6 个项目 AGENTS.md」vs `09fe178` 已补齐 7 份 | 过时陈述 | 本轮按事实纠偏 |
| C-09 | `并行施工流程.md:60-64` 旧发布链（线上 version.json commit==HEAD）vs `ADR-0066:24,28`、`检查流水线.mjs:31-32`；`并行施工流程.md:68`、`platform/AGENTS.md:46` 把 L0–L3 纠偏误归 ADR-0067（实为 ADR-0068） | 旧口径残留 / 引用错标 | 本轮按事实纠偏 |
| C-10 | `需求规格.md:16` RB-08「单一派生站点发布链路已完成」、`产品一页纸.md:4,13-15` 冻结 15 系统/83 层 + 验收台 + 门禁全绿 vs `ADR-0047/0065/0066/0068` 与新冻结架构 | 产品锚过时 | 登记待裁决；本轮不改冻结需求锚 |
| C-11 | `adr/README.md:7,64` 称「共 49 条」止于 ADR-0061，实际 60 份（缺 0062–0068） | 索引失真 | 本轮补索引并纳入 ADR-0069 |
| C-12 | `能力资产使用与升级.md:38,60-61` 仍写「14 条能力/14 副本」vs 实测 18 条/19 副本 | 统计过期 | 本轮同步为机器实测值 |

## 四、保留 / 修订 / 过时文件清单

| 分类 | 文件（相对仓库根） | 处置 |
|---|---|---|
| **保留（现行事实源）** | `platform/governance/J02_docs/承载点登记.json`、`分层标准.md`、`adr/ADR-0047*`、`adr/ADR-0066*`、`adr/ADR-0068*`、`platform/tools/copy-asset.mjs`、`asset-catalog.mjs`、`check-gate.mjs`、`kaiwu-core.mjs`、`kaiwu.mjs`、`projects/*/AGENTS.md`、`projects/*/project.config.json`、`projects/*/check.mjs` | 不搬迁、不删除；作为渐进迁移基线 |
| **修订（过时陈述纠偏）** | `platform/governance/J02_docs/adr/README.md`、`platform/governance/J04_skills/流程/AI架构建设任务台账.md`、`AI高效开发工作流.md`、`并行施工流程.md`、`能力资产使用与升级.md` | 仅订正与已生效提交/裁决不符的语句，不改变架构口径 |
| **过时 / 待裁决（不删除）** | `platform/governance/J02_docs/目标态与全链条迁移规划.md`、`platform/governance/J01_product/产品一页纸.md`、`需求规格.md`、`adr/ADR-0065*`、`adr/ADR-0055*`、`platform/governance/J04_skills/流程/工程治理与质量门重构-M7.md`、`全仓库事实审计报告-M1.md` | 保留历史；在 ADR-0069 标明被取代关系，待首席架构师裁决后再统一退役 |
| **PR #1 分支独有（不动）** | `ADR-0064`、S84–S89、`开物全仓库架构审计与分阶段建设总执行书.md` 及分支改写版文档 | 不合并、不编辑、不关闭 |

## 五、现存资产分类总览（详见 ADR-0069 §六）

- `projects/storefront`：`reference`，能力消费黄金样板（7 个复制资产、5 个测试、零平台 import），作为阶段 F 项目自治验证对象；**不认定为商业产品**。
- `projects/{admin-demo,admin-scaffold,cooladmin}`：`reference`，内化/教学对照样板。
- `projects/console`：治理/验收工具（派生静态站已按 ADR-0066 退役），非业务产品。
- `projects/{cockpit,crud-kit}`：`prototype`，方向与技术验证，非产品。
- `examples/{standalone,migrated-storefront}`：历史迁移对照样本；`check.mjs` 仍直接 import 平台私有门禁脚本，是阶段 G 解耦对象。

> 分类依据：`projects/*/project.config.json` 的 `maturity`/`role`、`package.json` 的 `platformAgnostic: true`、真实源码 import 图（E2/E0），不按目录名称推断。
