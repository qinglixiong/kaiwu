# 收尾两条通道：CLI 发布与统一平台版本

## Summary

把已经预留、但没走完的两条通道补完，不重新设计架构：

1. **分发通道**：把 `kaiwu-cli` 真正做成可 `npm i -g` 的公开包（用户已定渠道）。
2. **版本通道**：引入**统一平台发布版本** `vX.Y.Z`，聚合资产版本、模板版本与 CLI 版本，让项目能回答「我是从哪个平台版本拿的能力、落后多少」。

用户提的模型在仓库里基本成立（平台/项目仓库身份独立、CLI 是唯一消费通道、版本传播必须显式）。但 P0 核查发现一个**会直接卡住第二条通道的硬事实**：现在构建出来的发布包里**没有能力资产，也没有 `capability` 命令**——`bin` 只跑 workspace/project manager，`resources/` 只含 `templates/` 与 `platform/profiles/`。也就是说，在 npm 分发下「项目通过 CLI 拿新依赖」目前不成立。本轮第一优先级是补上这一块。

## Current State Analysis（证据）

| 事实 | 证据 |
|---|---|
| 发布包可构建、可 `npm pack`、可仓库外安装 | `tooling/workspace/manager/publish/build.ts`；`tooling/workspace/tests/cli-package.test.ts`（装到临时目录，`KAIWU_PLATFORM_ROOT` 指向不存在路径仍可 `workspace init` / `project create` / `status`） |
| 发布包只带模板与 Profile，不带能力资产 | `build.ts` 的 `copyResources` plans 只有 `templates`、`platform/profiles`（L149–152） |
| 发布包只有 workspace/project，没有 capability | `publish/bin.ts` → `runManagerCli`（`tooling/workspace/manager/cli-core.ts`） |
| capability 命令只存在于仓库内 dev CLI | `kaiwu.ts` L150–197 用 `createKaiwuCore()` 直接分派 `capability list/status/diff/add/upgrade/uninstall` |
| core 已支持根目录注入，改造成本低 | `createKaiwuCore({ repoRoot })`（`platform/tools/kaiwu-core.ts` L102–108）；`copy-asset.ts` 已有 `sourceRoot` 注入参数 |
| 版本四处分散、无平台级版本 | 根 `package.json` = `0.0.0`；`publish/package.json` = `0.0.0`；`platform/profiles/*/profile.json` 的 `version`/`templateVersion`（如 node-service 1.0.0 / 2.3.0）+ `profile.lock.json`；`资产版本清单.json` 24 条 semver |
| 发布策略已定规则但无流水线 | `发布与版本策略.md` §3：tag `v<version>` 不可移动、只从 CI 发布、发布前记录三项诊断证据；现状声明「尚未发布、无发布流水线」 |
| 能力资产体积 | `platform/frontend` 12M、`platform/public` 2.6M、`platform/backend` 116K、`templates` 700K、`platform/profiles` 40K（源体积，压缩后待实测） |
| 项目侧已有升级语义 | `capability diff/upgrade --apply` + `.provenance.json`（version、source、digest）+ 卸载保护；`能力资产使用与升级.md` 已定义显式复制、显式审查、显式升级 |

## Proposed Changes

### WP-1 让发布包真正能「拿新能力」（最高优先）

**目的**：npm 装的 CLI 也能完成 `capability list/status/diff/add/upgrade/uninstall`，否则「项目只经 CLI 接触平台」这条桩在分发后断开。

- `tooling/workspace/manager/publish/build.ts`
  - `copyResources` 的 plans 增加：`platform/frontend`、`platform/backend`、`platform/public`、以及 `platform/governance/standards` 下的 `资产版本清单.json`、`能力资产目录.json`、`准入定义.json`、`公共目录准入策略.json`、`许可策略.yaml`。
  - 现有四道构建门禁（编译闭包、无仓库绝对路径、资源清单可重算、开发态适配器不进包）保持不变；资源清单自动覆盖新增文件。
  - 构建结束打印资源文件数与 tarball 体积，写入 CHANGELOG 证据。
- 新增 `tooling/workspace/manager/publish/cli.ts`：发布包总入口——`installBundledPorts(resourcesRoot)` + `createKaiwuCore({ repoRoot: resourcesRoot })`，分派 `workspace|project|capability|--version`。
- `tooling/workspace/manager/publish/bin.ts`：改为调用上面的总入口（bin 路径与 `package.json` 的 `bin.kaiwu` 不变）。
- `platform/tools/kaiwu-core.ts`：把 `kaiwu.ts` 里内联的 `capability` 子命令分派抽成 `runCapabilityCommand(core, subcommand, args): number`，**dev 与发布包共用同一实现**。
- `kaiwu.ts`：`command === 'capability'` 分支改为调用 `runCapabilityCommand`，输出与退出码不变。
- `tooling/workspace/manager/publish/adapters/bundled.ts`：登记 assets 资源根（与 profiles/templates 同法），供 capability 解析来源路径。

### WP-2 统一平台发布版本

**目的**：把「平台改动 → 新版本 → 项目显式升级」中间缺失的那一步补上；资产仍各自 semver，但被一个平台版本聚合。

- 新增 `platform/releases/manifest.json`（schema `kaiwu.release/1`）：`version`、`cliVersion`、`generatedAt`、`assets[]`（asset / version / sha256）、`profiles[]`（id / version / templateVersion / semanticDigest）、`templatesDigest`、`resourceDigest`。**唯一真源，不手改**。
- 新增 `platform/tools/release-manifest.ts`：`--write`（重算写入）、`--check`（与当前仓库状态比对，不一致列出差异并退出码 1）。接入根 `package.json` scripts：`"release:manifest": "node platform/tools/release-manifest.ts --write"`。
- 新增 `platform/tools/release.ts`：`--version <x.y.z>` 单点升版——写根 `package.json`、`publish/package.json`，再调用 release-manifest 重算；拒绝：非 semver 前进、工作区有未提交改动、版本低于已发布 tag。
- `platform/tools/copy-asset.ts`：`buildProvenance` 增加 `platformVersion` 字段（来自 release manifest）；`kaiwu capability status` 输出该字段，使项目可回答「装自哪个平台版本」。
- 文档同步：`发布与版本策略.md`（§3 现状改为「版本真源 = `platform/releases/manifest.json` + tag」）、`能力资产使用与升级.md`（新增「平台版本」小节）、`docs/reference/README.md`（新增 npm 安装方式与 `kaiwu --version`）、`templates/AGENTS.md` 不涉及。
- `CHANGELOG.md`：Unreleased 记录两条通道。

### WP-3 发布流水线（只对 tag 生效，不是开发门禁）

- 新增 `.github/workflows/release.yml`：`on: push: tags: ['v*']`；`permissions: contents: read`；步骤：
  1. checkout + setup-node 26 + `npm ci`
  2. `node platform/tools/release-manifest.ts --check`
  3. 断言 `v<manifest.version>` == 触发 tag（tag 不可移动的前提）
  4. `node tooling/workspace/manager/publish/build.ts --out .release/pkg`
  5. `npm pack` 后装进临时目录，冒烟：`kaiwu --version`、`workspace init`、`project create`、`capability list`
  6. `npm publish --provenance --access public`（`NPM_TOKEN` 来自仓库 secret）
- 不设为 required status check，不触发 PR 检查；与「零强制开发门禁」不冲突（发布属授权门动作）。

### WP-4 授权门与执行前置（必须停下确认）

- **npm 包名可用性**：先只读执行 `npm view kaiwu-cli version`。若已被占用或与现有项目冲突，立即停下，改走 `@qinglixiong/kaiwu-cli`（需用户确认 scope）。
- **npm 凭据**：`NPM_TOKEN`（automation/2FA 策略）由用户提供或授权在 GitHub 配置；不写入仓库、不写入 CHANGELOG。
- **首次 `npm publish` 属不可逆外部动作**：本计划只把流水线与包准备好并完成本地 tarball 冒烟；真正首发需用户显式授权后由 tag 触发。
- **许可证**：包内 `LICENSE`/`NOTICE` 为 AGPL-3.0，发布前确认这一许可对公开分发是可接受的。

### WP-5 验收（按风险面取证）

- 定点测试：
  - `node --test tooling/workspace/tests/cli-package.test.ts`（扩展：包内 `capability list`、`capability add` 到临时项目、`capability diff` 无差异）
  - `node --test platform/tools/tests/kaiwu-cli.test.ts`（dev CLI 行为不变）
  - 新增 `platform/tools/tests/release-manifest.test.ts`（`--check` 在一致/不一致两种状态下正确退出）
- 手工冒烟（一次，记录在 PR）：`build.ts --out` → `npm pack` → `npm i -g ./kaiwu-cli-x.y.z.tgz` → 在 `/tmp` 新建工作区 → `project create` → `capability add` → 改一处平台资产后 `capability diff` 出现差异 → `upgrade --apply` 同步。
- 文档链接：`node platform/tools/check-docs.ts`。
- 不跑全量 `npm test`、不例行 `npm run check`、不跑 `contracts:check`（除非契约文件被改到）。

## Assumptions & Decisions

1. **资产随 CLI 包分发**，不让用户 clone 平台仓库：这是「CLI 是唯一消费通道」成立的前提。代价是包体积增大（源约 15M，压缩后实测并记录），可接受。
2. **单轴版本**：平台发布版本 = CLI 包版本 = `publish/package.json` 版本；资产与 Profile 保留各自 semver，被平台版本聚合，不被覆盖。
3. **不建第二个 CLI 入口**：抽 `runCapabilityCommand` 复用同一实现，dev 与发布包行为一致。
4. **首个可安装版本为 `0.1.0`**，不沿用 `0.0.0`（保留 `0.0.0` 表示「未发布」）。
5. **不做自动升级**：仍是 `diff` 审查 → `upgrade --apply` 显式同步，保留 `卸载保护` 与 provenance。
6. **模板升级不传播到既有项目**：项目是独立仓库，模板只在创建时生效；平台版本只描述「当时的模板版本」，不提供 retrofit。这是既有边界，本轮不改。
7. **不发私有 registry、不发 GitHub Packages**；分发只 npm 公共包 + （可选）GitHub Release 附件 tarball 作为镜像。

## Verification

| 检查 | 命令 | 期望 |
|---|---|---|
| 构建四道门禁 | `node tooling/workspace/manager/publish/build.ts --out /tmp/pkg` | 退出码 0，打印资源数与摘要 |
| 包内能力可用 | `node --test tooling/workspace/tests/cli-package.test.ts` | 全通过（含新增 capability 断言） |
| dev CLI 未回归 | `node --test platform/tools/tests/kaiwu-cli.test.ts` | 全通过 |
| 版本清单一致 | `node platform/tools/release-manifest.ts --check` | 退出码 0；改任一 asset 版本后应变 1 并列出差异 |
| 升版单点 | `node platform/tools/release.ts --version 0.1.0` | 三处版本同步；非前进或脏工作区被拒 |
| 文档 | `node platform/tools/check-docs.ts` | 链接一致 |

## 授权门（执行中必须暂停的点）

- 执行 `npm publish`（首次或任何一次真实发布）
- 配置 GitHub secret `NPM_TOKEN`
- 若 `kaiwu-cli` 名称被占用 → 改 scope 需要用户决定
- 任何 tag 的创建/推送

## 剩余风险

1. `kaiwu-cli` 名称可能已被 npm 占用（WP-4 首步核实）。
2. 包体积：资产全量随包，压缩后可能数 MB；若超出可接受范围，退路是「按需分包/首次使用时下载」，但那会引入网络依赖，默认不选。
3. 首次发布后撤回成本高（npm 版本不可复用），所以先本地 tarball 冒烟再发。
4. AGPL-3.0 对下游使用者的约束需用户确认接受。
5. 项目侧「落后多少平台版本」只到资产粒度 + `platformVersion` 字段；没有自动提示机制（按需 `capability status` 查看）。
