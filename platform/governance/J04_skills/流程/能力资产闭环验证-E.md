# 阶段 E · 能力资产闭环验证

> 状态：**DONE**（E0 机器证据 + E2 源码事实）
> 依据：`ADR-0069` §四、总施工令 §6 / §14；唯一事实源 `platform/governance/J02_docs/能力资产目录.json`、`资产版本清单.json` 与各包 manifest/version/contract。

## 一、资产分类与来源/版本/许可证/契约事实

- 平台桶：`platform/frontend/{components,tokens,themes,icons,layouts,bindings}`、`platform/backend/adapters`、`platform/public/{build-presets,contracts,test-suites}`，共 **18 条资产**（版本均 `0.1.0`），7 个项目 **19 个已安装副本**，0 条问题（E0 `node platform/tools/check-gate.mjs`）。
- 单包契约四件套：`.capability.json`（version/source/contractSurface/removable）、`manifest.json`（publicSurface/dependencies/dependencyClosure/runtime/sourceProvenance）、`version.json`（SemVer）、`contract.d.ts` + 自带 `tests/*.test.mjs` / `tests/uninstall.test.mjs`。
- 项目侧凭证 `.provenance.json`（`kaiwu-copy-asset/1`）记 `asset/version/date/source/sha256/side/files/contractTests/admission/upgrade: explicit-sync`；共 20 份（7 项目各 `design-tokens` + `project-gate`，`storefront` 另有 5 个前端组件）。
- **许可证边界（E2）**：全仓 AGPL-3.0；凭证未单列 license 字段，5 组 19 个 `storefront` 组件源码与平台源逐字节一致。`ADR-0069` §七已登记 AGPL 第 13 条风险与建议（PROPOSED，须单独审议，本轮未改许可与可见性）。

## 二、单能力真实闭环（`dialog` @ 临时独立项目）

使用 `platform/frontend/components/dialog` 在仓库外临时拷贝的 `admin-demo` 上执行：

| 环节 | 命令 / 调用 | 结果与证据 |
|---|---|---|
| 发现 | `node kaiwu.mjs capability list` | 18 条资产 / 19 个安装副本 / 0 问题 |
| 安装 | `copyAsset(SOURCE, { project })` | 生成 `assets/dialog/.provenance.json`，`source=platform/frontend/components/dialog`、64 位 sha256、`upgrade=explicit-sync` |
| 来源追踪 | `checkAssets(project)` | 0 违规；三方摘要一致 |
| 升级差异审查 | `diffProjectAssets` / `upgradeAsset`（默认只读） | `identical=true`，`applied=false`，未写文件 |
| 卸载预览与引用守卫 | `uninstallAsset`（默认预览；注入 `backend/ref.ts` 引用后重试） | 预览不删文件；存在引用时 `blocked=true` 并列出引用文件，拒绝卸载 |
| 卸载与复验 | `uninstallAsset(..., { apply: true })` / `kaiwu.mjs capability uninstall <项目> dialog --apply` | 删除本地 `assets/dialog`，`remainingViolations=0`，平台源 `SOURCE` 完好 |
| CLI 预览 | `node kaiwu.mjs capability uninstall <项目> dialog` | 退出码 0，输出「仅预览」，目录仍在 |

回归测试：`node --test platform/tools/tests/uninstall-asset.test.mjs` → **2 pass / 0 fail**；已登记进 `platform/tools/self-test.mjs`。

## 三、真实跨副本显式升级（`project-gate` 支持独立仓库 `.git/`）

阶段 F 独立 checkout 验证发现 `project-gate@0.1.0` 把独立产品仓库自身的 `.git/` 误判为未登记顶层目录。按显式升级流程处置：

1. 改源 `platform/public/test-suites/project-gate/src/admission.mjs`：顶层目录循环跳过 `.git`。
2. `node platform/tools/copy-asset.mjs --diff projects/storefront project-gate` → `[有差异] ~ src/admission.mjs`（只读审查）。
3. `node platform/tools/copy-asset.mjs --upgrade projects/storefront project-gate --apply` → `[copy-asset --upgrade] 已显式同步：assets/project-gate → version=0.1.0`。
4. 对其余 6 个项目逐个 `--upgrade ... --apply`，同步凭证 sha256。
5. `node platform/tools/asset-catalog.mjs` → 重生成 `18 条能力资产` 目录。
6. `node platform/tools/check-gate.mjs` → `18 条资产 / 7 个项目 / 19 个已安装副本`，退出码 0。
7. `platform/governance/J03_rules/门禁/检查准入定义.mjs` 同步跳过 `.git`，保持平台门禁与项目门禁判定一致。

## 四、卸载模式结论

已补齐 CLI 级 `uninstall`（默认只读预览、`--apply` 显式删除、消费侧引用守卫、删除后守卫复验），完成「安装 → 凭证追踪 → 差异审查 → 显式升级 → 卸载 → 复验」真实闭环；不建 Registry/Resolver/中央运行时，符合 AHA 与总施工令 §6。

## 阶段 1.1.3 修正链接

阶段 E 的卸载闭环已按《阶段1.1.3-公共目录发布与能力资产卸载安全修正设计.md》重新验证：引用扫描扩展到项目根全量受支持源码/配置（含 JSX/TSX/Vue/Svelte/Astro/modules/pages/根入口/CSS/HTML/alias），unknown、IO 错误、symlink 越界、digest mismatch 均 fail closed；预览与 apply 共享 scanDigest，删除范围严格限制在 provenance 安装目录。测试与 CI 证据见 `阶段1.1.3-公共目录与资产卸载安全修正施工回执.md`，本轮不扩大为真实发布或全仓资产迁移。
