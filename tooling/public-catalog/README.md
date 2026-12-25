# 公共发现目录最小构建（阶段 1.1 信任边界）

对应首席架构师裁决的《阶段 1.1：公共发布信任边界详细设计》（`platform/governance/J02_docs/阶段1.1-公共发布信任边界详细设计.md`）与架构基线《Kaiwu开发者平台与ControlCenter目标架构.md》。本工具只做静态公共发现面与契约，不建 Control Center、不接真实仓库、不部署生产。阶段 2.0 登记最小闭环契约与确定性模拟器见 `tooling/registration-simulator/README.md` 与 `platform/governance/J02_docs/阶段2.0-项目自动登记最小闭环详细设计.md`。

## 四类数据与信任边界

1. `kaiwu.project.json`（ProjectDeclaration）：项目自报，只表达身份定位与 `publication.optIn`，不含 `visibility`/`verifiedPublic`/`verifiedAt`。
2. `RepositoryVerification`：服务端授权 GitHub Adapter 产出的核验事实（本阶段仅由测试 fixture adapter 注入）；以 `repositoryId` + `ownerId` 为稳定身份。
3. `ProjectRegistration`：登记服务维护的服务端绑定记录，不由项目仓库提供。
4. `PublicationDecision`：由纯函数 `evaluatePublication` 计算，fail closed；仅 `eligible` 项目进入最小公开投影。

生产构建入口**不接受默认 fixture 目录**：未显式注入 registration/verification 时直接拒绝发布（fail closed）。`--preview-test-adapter` 仅用于受控测试与静态预览，不构成生产信任来源。

## 输入与输出

- 契约 Schema（12 份，位于 `platform/contracts/D08_port/schemas/`）：`kaiwu-project`、`asset`、`catalog`、`kaiwu-assets-lock`、`provenance`、`repository-verification`、`project-registration`、`publication-decision` 及原有 4 份。
- 声明 fixtures：`platform/delivery/I01_build/tools/fixtures/developer-platform/`（仅 `assets/*.yaml`、`projects/*.json`、资产消费锁与副本凭证）。
- 测试专用登记/核验 fixtures：`tooling/public-catalog/test-fixtures/`（通过 `test-adapter.mjs` 显式加载）。
- 产物：`dist/catalog.json`、`dist/search-index.json`、`dist/index.html`（DOM textContent 渲染，无 innerHTML）。

## 命令

```bash
node tooling/public-catalog/build.mjs                                   # fail closed：拒绝无独立登记/核验输入
node tooling/public-catalog/build.mjs --preview-test-adapter             # 仅测试/预览：显式注入 fixture-only adapter
node tooling/public-catalog/build.mjs --check --preview-test-adapter     # 校验投影不变量与敏感模式
node platform/delivery/I01_build/tools/validate-schemas.mjs --ci         # CI 已调用：12 份 Schema + fixtures + 投影
node --test tooling/public-catalog/tests/*.test.mjs                      # 6 项保留测试 + 23 项设计 §8 场景测试
```

## 安全规则

- 所有失败默认不公开；`evaluatePublication` 输出稳定 `reasonCodes`，不含秘密或内部敏感信息。
- 最小公开投影仅允许 `projectId / name / summary / platform / repositoryUrl / license / maintenanceStatus / lastVerifiedAt`；`repositoryUrl` 由核验后的 `canonicalFullName` 生成，`license` 来自核验/许可审查结果。
- 输出逐文件 secret scan；资产缺 `license.spdx` / `contractVersion` / `verification` / `exit` 或消费锁与权威许可不一致即拒绝构建；构建失败不阻断产品自身 build/test/deploy。
