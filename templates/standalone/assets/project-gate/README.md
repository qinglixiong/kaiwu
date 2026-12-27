# project-gate 0.5.1

> 消费侧：public · 种类：test-suites · 版本：0.5.1 · 来源：`platform/public/test-suites/project-gate`

## 职责

独立产品可自带的项目级准入检查包（零平台路径、零第三方依赖）。0.5.1 把新能力包 `ai-dev-control-plane` 纳入随包资产清单（`data/asset-manifest.json`）；0.5.0 起把项目声明切到 S03 单轨：`kaiwu.project.json`（`kaiwu.project/1`）是唯一主声明，gate 以**随包冻结的 S03 校验核心**（`data/schemas/project.schema.json` + `data/schemas/common.schema.json`，与 `platform/public/contracts/project-model/schemas/` 逐字节一致，由 `tests/snapshot-sync.test.ts` 守护）加 `metadata["kaiwu.product"]` 产品化事实做薄校验；`project.config.json` 投影退役，只在项目**没有** S03 声明时按只读兼容读取一次并提示迁移。

0.2.0 起的自适应原则保持不变：

- 不强制 `frontend/backend/domain/infrastructure` 等固定目录名，不设目录深度、文件数、源码行数上限；
- 工具通过声明定位：`locations`（source/test/generated/runtime-data/contract/instruction）、`projectContracts`、`sourcePolicy.languages`、`commands`、`capabilityRefs`/`assetRefs`、`instructionRefs`、`modules`、`environment`、`profileRefs`/`targetRefs`、`metadata["kaiwu.product"]`（成熟度、角色、消费侧、项目上下文、部署档位、模板来源）；
- 语义与安全校验：路径相对项目根、禁止 `..`/绝对路径/反斜杠、符号链接逃逸拒绝；命令必须是 argv 数组，禁止 shell 解释器与 shell 控制字符；模块依赖不得未知或成环；密钥文件名与私钥内容拒绝；第一方源码扩展名必须在 `sourcePolicy.languages[].extensions` 显式声明（不再是 0.4.x 的“允许的非 TS 白名单”）；含第一方源码却未被任何 location 覆盖的目录/根文件会被拒绝；
- 能力副本校验：`assetRefs`/`capabilityRefs` 与 `assets/<id>/` 一致；`.provenance.json` 字段、格式、SemVer、日期、sha256 内容摘要、`manifest.json` 身份/版本/消费侧/契约版本、版本清单登记、契约面证据与真实卸载测试全部通过；跨消费侧误装拒绝（`consumerSides`）；
- 项目上下文：`metadata["kaiwu.product"].projectContext` 必须是 `kaiwu.project-context/1` JSON，严格区分用户要求/偏好/参考/建议/已批准决策/未知/假设/任务、验收与证据（`ai-suggestion`/`assumption` 不得为 `approved`；`approved-decision` 必须有 `approvedBy`）。

`kind` 取值回归 Schema 权威（含 `other`），0.4.x 中收窄的 `PROJECT_DECLARATION_KINDS` 词表已删除。

## 兼容与迁移

- **主声明**：`kaiwu.project.json`（`kaiwu.project/1`）。存在即按 S03 判定；同时存在 `project.config.json` 时只出一条 note，不参与判定。
- **只读兼容**：项目没有 `kaiwu.project.json` 时，gate 才回退读取 `project.config.json`（`kaiwu.product/2` / 旧 `kaiwu.product/1` / `kaiwu.project-config/1`），只做安全（密钥/符号链接）与能力资产校验，并提示迁移。
- 迁移步骤、九个外部独立产品的影响清单与验证方式见同目录 `MIGRATION.md`；草稿生成仍可用 `platform/tools/migrate-product-config.ts`。

## 契约面

对外暴露 `contract.d.ts`、`manifest.json`、`version.json`、`data/*.schema.json`、`data/schemas/*.schema.json`（S03 校验核心快照）、`data/admission.json`、`data/asset-manifest.json` 与 `src/*.ts` 实现（含 `validateProjectDeclaration`、`loadProjectManifestSchema`、`loadProjectModelRegistry`）；`tests/` 覆盖 Schema 正反例、不同目录布局与运行时、argv 安全、模块依赖、能力副本 provenance/篡改、项目上下文、S03 声明正反例与旧声明兼容回落、快照漂移与卸载。

## 退出方式

产品侧删除 `assets/project-gate/` 并移除 `check.ts` 导入即可退出；不注册、不上报、不依赖其他能力包。`tests/uninstall.test.ts` 验证拷贝-删除后零残留。
