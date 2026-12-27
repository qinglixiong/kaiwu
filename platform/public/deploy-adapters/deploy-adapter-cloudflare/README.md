# deploy-adapter-cloudflare

> Consumer: public · Kind: deploy-adapters · Version: 0.1.0

A3a 的首个部署适配器资产：面向 Cloudflare Pages + Workers 的描述资产、纯函数规划器与可注入宿主端口的单步执行器。设计依据是已合入专项架构《应用运行时与部署交付架构》§8.2、§8.5、§10（V1/V4）、§12 A3a 与 ADR-0078。

本包只交付**描述资产 + 可复用实现 + fake-host 验证**。不持有真实凭据、不联网、不实现真实 Cloudflare CLI/API 调用、不修改 Control Center 或其他产品仓库；真实 V2/V3 部署需另行任务授权。

## 资产组成

- `adapter.json`（`kaiwu.deploy-adapter/1`）：适配器身份、权限目录、凭据需求与能力边界；权限词表唯一来源。四个权限：`cf.pages.deploy`（非破坏，账户级）、`cf.worker.deploy`（非破坏，账户级）、`cf.route.write`（非破坏，zone 级）、`cf.resource.delete`（破坏，仅限本次部署创建的资源）。
- `host-capability.json`（`kaiwu.host-capability/1`）：Cloudflare 宿主能力画像，`profileDigest` 为剥离自身字段后的 RFC 8785 摘要；`measuredAt=null`，文档项保留 `documented` 依据，未实测项保持 `unmeasured`，不把未知当支持。
- `src/plan.ts`：纯函数 `plan(manifest, profile, envConfig)`（别名 `planDeployment`）与 `planCleanup(resources)`。
- `src/execute.ts`：`executeStep(step, ctx)`，通过注入的 `CloudflareHostPort` 执行单个已授权步骤；每次只向宿主端口传该步骤权限所需的凭据子集，失败消息脱敏。
- `src/cli.ts`：无网络规划 CLI（`describe` / `plan` / `plan-cleanup`），只输出 JSON 规划结果，不执行真实部署、不读取 `process.env`。
- `src/catalog.ts`、`src/types.ts`、`src/index.ts`、`contract.d.ts`：运行时自包含源码与公开契约面，零平台路径导入。

## 调用方契约边界

1. 调用方必须先经 `deployment` 与 `host-capability` 公共契约校验 Deployment Manifest、Cleanup Plan 与 Host Capability Profile（含 `verifyHostCapabilityProfileDigest`）；适配器只复核 schema、身份与摘要一致性，不重复实现 canonical JSON。
2. 执行前由 harness 逐步调用 `checkStepAuthorization` / `authorizeCleanupExecution`；授权校验、撤销、过期、stepPlanDigest 与资源归属拦截由 harness 负责，未通过授权的步骤不得进入 `executeStep`。
3. `plan()` 返回的 `steps[]` 严格保持 `{stepId, op, resourceId?}` 形状，可直接传给 `computeStepPlanDigest(steps)` 参与授权绑定；`planCleanup()` 返回的 `steps[]` 每项必带 `resourceId`，只产生 `cf.resource.delete`。
4. `executeStep(step, ctx)` 只接受 `adapter.json` `permissionCatalog` 中声明的 op；未知 op 返回 `UNKNOWN_PERMISSION` 且不调用宿主。`cf.resource.delete` 必须携带与原 `deploymentId` 标签一致的 `ctx.resource`，否则返回 `RESOURCE_NOT_OWNED_BY_DEPLOYMENT`。

## 规划语义

- `envConfig.artifactKinds` 支持 `static-bundle`、`worker-bundle`，必填且必须唯一：
  - `static-bundle` → 要求 `paths.staticBundle`、`projects.pagesProject`（小写字母/数字/连字符，≤63 字符），产出 `deploy-pages`（`cf.pages.deploy`，资源 `pages:<project>`）。
  - `worker-bundle` → 要求 `paths.workerBundle`、`projects.workerName`（同上规则），产出 `deploy-worker`（`cf.worker.deploy`，资源 `worker:<name>`）。
  - `routes[]` → 仅允许与 `worker-bundle` 同时使用，每一项为非空且无空白字符的路由模式；按输入顺序产出 `write-route-1..n`（`cf.route.write`，资源 `route:<pattern>`）。
- `plan()` 固定先 pages、再 worker、再 routes；`manifest.kind=rollback` 产出与 deploy 相同形态的步骤，`mode=rollback`，仍需独立回滚授权。
- `planCleanup(resources)` 仅接受本适配器生成的 `<pages|worker|route>:<name>` 资源 ID 且 `kind` 必须与前缀一致；输出按 route → worker → pages、同类按 `resourceId` 字典序排序，任意输入顺序得到相同步骤与步骤摘要。
- 清理资源列表与步骤非空；重复 `resourceId`、未知资源前缀、缺 `deploymentIdLabel` 均返回诊断错误。

## 错误码（适配器局部）

- 规划：`INVALID_DEPLOYMENT_MANIFEST`、`INVALID_HOST_PROFILE`、`PROFILE_DIGEST_MISMATCH`、`HOST_KIND_MISMATCH`、`ADAPTER_MISMATCH`、`INVALID_ENV_CONFIG`、`INVALID_CLEANUP_RESOURCES`。
- 执行：`ADAPTER_STEP_INVALID`、`ADAPTER_CONTEXT_INVALID`、`UNKNOWN_PERMISSION`、`ADAPTER_CREDENTIAL_MISSING`、`ADAPTER_ENV_CONFIG_INVALID`、`ADAPTER_STEP_RESOURCE_MISMATCH`、`ADAPTER_RESOURCE_REQUIRED`、`RESOURCE_NOT_OWNED_BY_DEPLOYMENT`、`ADAPTER_CANCELLED`、`ADAPTER_TIMEOUT`、`ADAPTER_HOST_ERROR`、`ADAPTER_HOST_INVALID_RESULT`、`ADAPTER_HOST_FAILED`、`ADAPTER_HOST_OUTCOME_UNKNOWN`。

## 宿主端口（Ports & Adapters）

`CloudflareHostPort.execute(operation, { credentials, timeoutMs?, signal? })` 是唯一宿主 I/O 边界：

- 操作是结构化的（`pages.deploy` / `worker.deploy` / `route.write` / `pages.delete` / `worker.delete` / `route.delete`），不把真实 CLI 参数写死在纯规划器里；实际执行环境（V2）负责用最小权限 token 将操作映射为 Cloudflare CLI/API（`automation: ["cli"]`）。
- A3a 仅提供端口契约与 fake host；真实 Wrangler/Cloudflare API 调用与账号/zone 验证留待 V2 另行授权任务。
- 执行 `cf.resource.delete` 删除 `route:<pattern>` 时，`executeStep` 的 `ctx.envConfig.projects.workerName` 必须提供所属 Worker 名称；部署与清理应复用同一份 envConfig。
- 重复提交幂等、授权撤销/过期、对账与终态投影由 harness 与 deployment 契约状态机负责（T12 已交付），适配器只做单步执行与结构化状态回报。
- 残余风险沿用专项架构 §8.5：适配器是拷源码代码，token 才是真正强制层；最小作用域 token、代码评审、逐步日志与部署后对账是缓解措施。

## CLI（无网络）

```bash
node platform/public/deploy-adapters/deploy-adapter-cloudflare/src/cli.ts describe
node platform/public/deploy-adapters/deploy-adapter-cloudflare/src/cli.ts plan \
  --request platform/public/deploy-adapters/deploy-adapter-cloudflare/fixtures/valid/plan-full.json
node platform/public/deploy-adapters/deploy-adapter-cloudflare/src/cli.ts plan-cleanup \
  --resources platform/public/deploy-adapters/deploy-adapter-cloudflare/fixtures/valid/cleanup-resources.json
```

`plan` 也支持 `--manifest <path> --env-config <path> [--profile <path>]`；`--profile` 缺省读取本资产 `host-capability.json`。成功退出码 0，规划失败 1，参数错误 2。

## 测试

```bash
node --test platform/public/deploy-adapters/deploy-adapter-cloudflare/tests/*.test.ts
npm run typecheck
npm run contracts:check
node platform/tools/check-capabilities.ts
node platform/tools/check-all.ts
```

- `tests/descriptor.test.ts`：`adapter.json` 经 `validateDeployAdapterDescriptor`；`host-capability.json` 经 `validateHostCapabilityProfile` 与摘要重算；运行时文件自包含与零平台路径/零网络/零环境变量静态扫描；遍历 `fixtures/valid/plan-*.json` 断言所有步骤 op ∈ permissionCatalog、凭据覆盖全部权限、plan 确定性且不修改输入；CLI/执行错误路径。
- `tests/plan.test.ts`：各产物组合、回滚、确定性、防止部署计划产生破坏性 op、清理计划排序与 `validateCleanupPlan` 集成。
- `tests/execute.test.ts`：最小凭据转发、凭据/操作/资源配置拒绝、成功结果资源归属与外部 ID、脱敏、宿主失败/取消/超时/unknown 映射。
- `tests/fake-host.test.ts`：fake-host 注入取消、超时、宿主错误、授权拒绝（经公共契约 `checkStepAuthorization`）、清理失败、回滚失败恢复路径。