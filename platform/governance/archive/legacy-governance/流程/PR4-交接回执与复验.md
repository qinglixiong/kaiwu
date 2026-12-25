# PR #4 · 交接回执与 CI 复验记录

> 状态：**DONE**（E0 机器证据 / E1 GitHub Actions 事实）；PR #4 暂不合并，停在 PR 等待首席架构师独立审查。
> 归口执行卡：`S80`（样板验证与新项目脚手架，仓库既有卡 `执行卡/S80-样板验证与新项目脚手架.md`）；提交标签 `[card:S80]`。
> 当前分支 tip：`af861965f131af41cd8ef81153262101b1423848`（后续若有回执文档提交，以 PR 描述中的最新 SHA 为准）。

- 归类：平台治理、能力资产闭环、项目自治样板验证与最小工作区工具（非业务功能）；归口既有执行卡 S80，关联 S82 平台资产口径。
- 查承载：架构候选正本 `platform/governance/J02_docs/adr/ADR-0069-开物整体架构纠偏与三层冻结架构.md`（`proposed`，待首席架构师裁决）；冲突登记 `阶段A-远端事实与规划冲突审查.md`；资产正本 `能力资产目录.json` / `资产版本清单.json` / 各包 manifest 与 `.provenance.json`；质量门沿用 ADR-0068；作业流程正本 `交付与复盘流程.md`。
- 改哪层与为什么：改 J02 ADR 与承载登记（状态回归 proposed，纠偏过时索引）、J03 准入门禁（解除独立仓库 `.git/` 误判）、J06 检查与工具脚本（能力卸载、锁同步）、J04 流程证据与模板；项目侧改 `projects/storefront/backend/service.ts` + 新增测试（新会话真实任务验证）、7 项目与 2 示例安装/升级本地 `project-gate` 解除平台私有脚本依赖；新增 `tooling/workspace/` 最小工作区 CLI 与独立产品 CI 模板；`.github/workflows/pr-checks.yml` 补构建前置步骤以修复干净检出 CI 失败。
- 影响哪些投影与不做范围：影响 `platform.lock.json`、`能力资产目录.json`、7 项目 + 2 示例 `assets/project-gate` 凭证与副本、独立 checkout 产物 `backend/dist/service.mjs`；**不做**：不合并 PR #1/#2/#3、不改 `main`、不删历史资产、不做大规模目录迁移、不改许可证/可见性、不部署生产、不宣称 ADR-0069 已获最终批准。

## 一、自动检查失败根因与修复（按时间顺序）

| 轮次 | Actions 运行 | 失败原因 | 修复 |
|---|---|---|---|
| 1 | `51803673637` | PR 描述缺归口四项、`执行卡：S<n>` + `[card:S<n>]`、`## 验证证据`，步骤 4 失败致步骤 5/6 跳过 | 用真实既有 `S80` 卡与 `[card:S80]` 重写 PR 描述，本地跑 `检查PR回执.mjs --body-file` 通过 |
| 2 | `51806879839` | 步骤 4/5 通过；步骤 6 L2 3/38 失败：① 本地 `25f09b4` 未推送，CI 仍在旧 `abfccfb` 上跑锁不一致；② `dependency-graph.json` 干净检出为 684 文件而本地含 `generated/` 为 700；③ `构建脚本登记` 的 `component-workbench`/`figma` 产物目录在干净检出不存在 | ① 推送 `25f09b4`（ADR-0069 状态回归 proposed + 重锁）；② 在 `pr-checks.yml` 增加 `node platform/delivery/I01_build/build-all.mjs` 前置步骤（与 `deploy.yml`「构建 → 质量门」顺序一致），在干净检出重建依赖图与产物，不放宽任何断言 |
| 3 | `51807339345` | 无失败 | 全绿：交接回执、构建前置、Schema、L2 `40/40` 全部 success |

## 二、最终 CI 实测证据（run `51807339345`）

链接：https://github.com/qinglixiong/kaiwu/actions/runs/51807339345

| 步骤 | 结论 | 日志关键行 |
|---|---|---|
| PR 交接回执（归口回执＋卡号） | success | `PR 交接回执通过：归口四项非空，卡号 S80 与 [card:S80] 一致，验证证据在位` |
| 构建生成物（干净检出前置） | success | `I01 编排：17/17 个包重建完成` |
| 开发契约 Schema 与样例校验 | success | `Schema 与样例校验通过：4 份 Schema 自身合法；fixtures/manifest.json 与 fixtures/use-cases.json（3 条用例绑定）全部符合契约` |
| 分层质量门（L2 按 PR 变更范围） | success | `统一检查通过：40/40 项（L2-integration） · 用时 7.8s`；`依赖图检查通过：层边 69 / 系统边 29 / 项目边 0`；`构建脚本登记：17 个生成器包三件套齐全` |

## 三、ADR-0069 状态核对

- `ADR-0069` 头部状态已由 `accepted` 回归 **`proposed`（待首席架构师最终裁决，不宣称已获最终批准）**；`deciders` 写明「首席架构师（最终裁决，待签）」；`ADR-0065` 恢复 `proposed`；`adr/README.md`、`承载点登记.json`、`AI架构建设任务台账.md`、`阶段A-远端事实与规划冲突审查.md` 同步改为候选/待裁决口径。
- `platform.lock.json` 已重生成并校验（15 系统，sourceDigest `c3460970e734…`）。

## 四、未解决问题与边界

- **NOT RUN**：L3 全量 `verify --full` / `full-verify.yml`；本轮非里程碑全量验收。
- **BLOCKED / 待裁决**：C-01…C-12 规划冲突与 PR #1 的最终取舍；ADR-0069 最终批准状态。
- **PARTIAL**：`启动.mjs` / `shell.config.mjs` 仍按旧 `project.json` 发现项目，本轮仅记录。
- **PROPOSED**：AGPL 第 13 条覆盖复制源码的义务审计、许可证/商业授权方案与公开前 secret scan。
- 未合并 PR、未改 `main`、未碰 PR #1、未改许可证/可见性/生产环境。

## 五、回滚

PR #4 提交按逻辑独立：`76f6035` → `6c5f7f8` → `abfccfb` → `25f09b4` → `af86196` → 本回执提交；可逐个 `git revert`，`platform.lock.json` 随架构/文档提交一并回退；历史 ADR 正文与资产未改写或删除。
