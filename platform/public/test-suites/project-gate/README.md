# project-gate 0.4.0

> 消费侧：public · 种类：test-suites · 版本：0.4.0 · 来源：`platform/public/test-suites/project-gate`

## 职责

独立产品可自带的项目级准入检查包（零平台路径、零第三方依赖）。0.4.0 在 0.3.0 身份对齐基础上增加 `kaiwu.project.json` 结构层校验（S03 必填字段、未知顶层字段、projectId UUIDv7、kind 枚举）；产品声明仍为 `kaiwu.product/2`。0.2.0 起采用**自适应项目声明 + 显式路径映射**：

- 产品唯一声明为 `project.config.json`（`kaiwu.product/2`），由随包 `data/product.schema.json` 做严格 JSON Schema 校验（未知字段拒绝）；
- 不强制 `frontend/backend/domain/infrastructure` 等固定目录名，不设目录深度、文件数、源码行数上限；
- 工具通过声明定位：`runtimeTargets`（运行目标/入口）、`paths.sourceRoots/tests/generated/runtimeData`、`contracts`、`modules`、`commands`、`environment`、`deploymentProfiles`、`aiInstructions`、`projectContext`、`templateProvenance`、`capabilities`；
- 语义与安全校验：路径相对项目根、禁止 `..`/绝对路径/反斜杠、符号链接逃逸拒绝；命令必须是 argv 数组，禁止 shell 解释器与 shell 控制字符；模块依赖不得未知或成环；密钥文件名与私钥内容拒绝；第一方源码范围内非 TypeScript 文件须在 `sourcePolicy.allowedNonTypeScript` 逐项说明，否则拒绝；含第一方源码却未被任何语义映射覆盖的目录/根文件会被拒绝；
- 能力副本校验：声明 `capabilities` 与 `assets/<id>/` 一致；`.provenance.json` 字段、格式、SemVer、日期、sha256 内容摘要、`manifest.json` 身份/版本/消费侧/契约版本、版本清单登记、契约面证据与真实卸载测试全部通过；跨消费侧误装拒绝（`consumerSides` 或由 `runtimeTargets` 推导）；
- 项目上下文：声明的 `projectContext` 必须是 `kaiwu.project-context/1` JSON，严格区分用户要求/偏好/参考/建议/已批准决策/未知/假设/任务、验收与证据（`ai-suggestion`/`assumption` 不得为 `approved`；`approved-decision` 必须有 `approvedBy`）。

## 兼容与迁移

- 旧 `kaiwu.product/1` 与 `kaiwu.project-config/1` 以 legacy 模式兼容读取：只做安全（密钥/符号链接）与能力资产校验，**不再执行**旧固定目录/深度/行数限制；notes 会提示迁移到 `kaiwu.product/2`。
- 迁移步骤：按最终 `kaiwu.product/2` 重写 `project.config.json`（可用 `platform/tools/migrate-product-config.ts` 生成草稿再人工核对）；通过 CLI 显式升级 `project-gate`；移除旧 `gateProfile()` 固定词表依赖。

## 契约面

对外暴露 `contract.d.ts`、`manifest.json`、`version.json`、`data/*.schema.json`、`data/admission.json`、`data/asset-manifest.json` 与 `src/*.ts` 实现；`tests/` 覆盖 Schema 正反例、不同目录布局与运行时、argv 安全、模块依赖、能力副本 provenance/篡改、项目上下文与卸载。

## 退出方式

产品侧删除 `assets/project-gate/` 并移除 `check.ts` 导入即可退出；不注册、不上报、不依赖其他能力包。`tests/uninstall.test.ts` 验证拷贝-删除后零残留。