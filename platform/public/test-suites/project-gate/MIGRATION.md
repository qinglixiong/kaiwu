## 0.5.2（随包资产清单再同步）

0.5.2 只把 `data/asset-manifest.json` 重新同步为最新 `资产版本清单.json`（`button` 0.5.0、`dialog` 0.5.0、`cockpit-tokens` 0.3.1 等前端能力资产版本已更新），不改变 0.5.x 的声明模型、校验规则与兼容行为；无需迁移步骤。清单副本自此由 `platform/tools/sync-gate-manifest.ts` 从真源逐字节同步，禁止手工编辑。

## 0.5.1（随包资产清单同步）

0.5.1 仅把 `data/asset-manifest.json` 同步为最新 `资产版本清单.json`（新增随产品自带的能力包 `ai-dev-control-plane` 0.1.0），不改变 0.5.0 的声明模型、校验规则与兼容行为；无需迁移步骤。

# project-gate 0.5.0 迁移指南（S03 单轨声明）

0.5.0 起项目声明切到 S03 单轨：`kaiwu.project.json`（`kaiwu.project/1`）是唯一主声明，`project.config.json` 投影退役。gate 只在项目**没有** `kaiwu.project.json` 时回退读取旧声明（只读兼容），并出一条迁移 note。旧产品不升级也能继续跑 0.5.0 门禁；升级后可删掉旧声明。

## 1. 本次迁移做了什么

| 项 | 0.4.x | 0.5.0 |
|---|---|---|
| 主声明 | `project.config.json`（`kaiwu.product/2`） | `kaiwu.project.json`（`kaiwu.project/1`，随包 `data/schemas/*.schema.json` 校验） |
| 产品化事实 | 声明顶层字段（`maturity`/`runtimeTargets`/`deploymentProfiles`…） | `metadata["kaiwu.product"]`（S03 扩展位，未知键报错） |
| 定位字段 | `paths.sourceRoots/tests/...`、`contracts` | `locations`（kind=source/test/generated/runtime-data/contract/instruction）+ `projectContracts` |
| 消费侧 | `consumerSide`/`consumerSides` | `metadata["kaiwu.product"].consumerSides` |
| 源码语言 | `sourcePolicy.allowedNonTypeScript` 白名单 | `sourcePolicy.languages[].extensions` 正向声明（未声明即拒绝） |
| 能力副本 | `capabilities` 数组 | `capabilityRefs` + `assetRefs`（`deliveryKind` 映射到 vendored-copy/remote-adapter/reference-only） |
| `kind` | gate 内收窄为 6 值 | 回到 Schema 权威（含 `other`） |
| 模板 | `project.config.json.tpl` | `kaiwu.project.json.tpl`（渲染后原样落盘，不再生成投影） |
| 旧 CLI | `platform/tools/admission/*` | 已删除 |

## 2. 九个外部独立产品的实际影响

九个产品均已在各自仓库分支 `work/architecture-convergence-2026-12-26` 把 gate 副本升到 **0.2.0**、声明迁到 `kaiwu.product/2` 并通过 build/test/check（证据见 `platform/governance/architecture/阶段验收报告-架构收敛与工程体系实施-2026-12-26.md` §8）。下表是按该证据给出的 0.5.0 影响判断：

| 产品 | 上报提交 | 现有 gate | 现有声明 | 0.5.0 直接可用（兼容读） | 升级到 S03 需处理 |
|---|---|---|---|---|---|
| admin-demo | `36c1e0f` | 0.2.0 | `kaiwu.product/2` | 是 | 补 `kaiwu.project.json`；`consumerSides` 移入 product 元数据 |
| admin-scaffold | `a0c0de7` | 0.2.0 | `kaiwu.product/2` | 是 | 同上 |
| cockpit | `cbb62c2` | 0.2.0 | `kaiwu.product/2` | 是 | 同上；`runtimeData` 的 `data/` 改为 `locations(kind=runtime-data)` |
| console | `1832481` | 0.2.0 | `kaiwu.product/2` | 是 | 同上；`out` 生成物改 `locations(kind=generated)` |
| cooladmin | `8f5c1ac` | 0.2.0 | `kaiwu.product/2` | 是 | 同上 |
| crud-kit | `27a0cf4` | 0.2.0 | `kaiwu.product/2` | 是 | 同上 |
| migrated-storefront | `e9d5163` | 0.2.0 | `kaiwu.product/2` | 是 | 同上 |
| standalone | `30d2cff` | 0.2.0 | `kaiwu.product/2` | 是 | 同上；file-store 真实消费路径改 `assetRefs` |
| storefront | `1b15b5b` | 0.2.0 | `kaiwu.product/2` | 是 | 同上；10 个前端资产的 `capabilities` 改 `assetRefs`，保留 `deliveryKind=vendored-source` |

共同影响：**没有产品因为 0.5.0 立即变红**。九个产品都还没有 `kaiwu.project.json`，因此走兼容路径；只有当它们用 CLI 把 gate 升到 0.5.0 时，才会看到一条“请迁移到 kaiwu.project.json”的 note，而不是失败。

## 3. 迁移步骤（单产品）

1. 生成草稿：`node platform/tools/migrate-product-config.ts <项目目录>`（读旧声明，产出 S03 草稿；只做字段搬运，语义仍需人工确认）。
2. 补齐 S03 必填项：`projectId`（UUIDv7，与 `project-context.json` 的 `projectId` 一致）、`name`、`kind`、`locations`、`sourcePolicy`、`profileRefs`/`targetRefs`、`commands`、`instructionRefs`。
3. 产品化事实搬进 `metadata["kaiwu.product"]`：`maturity`、`role`、`consumerSides`、`projectContext`、`deploymentProfiles`、`templateProvenance`。顶层不允许出现未知字段。
4. 升级 gate 副本：`node kaiwu.ts capability upgrade <项目> project-gate --to 0.5.0`（或删除 `assets/project-gate/` 后重新安装）。
5. 本地跑 `npm run build && npm test && npm run check`，全绿后**删除** `project.config.json`——此时 gate 只认 S03 声明。

## 4. 兼容与验证（实测）

- 旧声明兼容回落在 gate 内由 `tests/project-gate.test.ts`「旧投影不参与判定 + 兼容回落」用例覆盖。
- 实测（T9 分支）：用 0.4.x 时段的 `project.config.json.tpl` 渲染出的旧声明（`kaiwu.product/2`，无 `kaiwu.project.json`）放进 0.5.0 模板项目，`node check.ts` 输出 `项目声明 schema=kaiwu.product/2（兼容）` 并**通过**（schema=kaiwu.product/2，消费侧=frontend+backend，能力副本=1）。
- S03 路径实测：`node kaiwu.ts create`（standalone 模板）与 `platform/tools/create-product.ts` 的 7 个 profile 全部生成 S03 声明，并通过模板自带 `check.ts`/`test`（clean-checkout 全过，见 `platform/tools/tests/create-product.test.ts`）。
- 快照守护：`tests/snapshot-sync.test.ts` 逐字节比对 `data/schemas/*.schema.json` 与 `platform/public/contracts/project-model/schemas/*.schema.json`，防止随包校验核心与平台契约漂移。

## 5. 回滚

gate 是可选资产：把 `assets/project-gate/` 换回 0.4.x 副本、恢复 `project.config.json` 即可回到旧口径；平台侧只需 checkout 到 0.4.x 的资产版本。S03 声明文件本身可保留（0.4.x 不读它，也不报错）。
