# deployment

> Consumer: public · Kind: contracts · Version: 0.1.0

A2b 的公开契约包：定义应用发布清单（release manifest）、部署清单（deployment manifest）、清理计划（cleanup plan）、部署适配器描述（adapter descriptor）、部署授权（deployment authorization）、不可变部署事件日志、部署记录投影、对账投影与锚点结构，并给出纯函数的校验、授权判定、事件追加、链校验与投影能力。设计依据是已合并专项架构《应用运行时与部署交付架构》§4、§6–§8、§6.7/§7.5/§8.6 的 SM/EV/TA 测试矩阵与 ADR-0078。

本包只做契约、固定时钟纯函数、内存态 compare-and-append 接口类型与夹具测试；不接入任何真实 Provider、不执行真实部署、不修改 Generator / Template / CLI / cockpit，也不改动 `project-model` / `execution-evidence` / `host-capability` 的既有 Schema。

## Schema（`schemas/`）

- `common.schema.json`（`urn:kaiwu:schema:deployment-common:1`）：摘要、时间戳、非空字符串、操作者、`targetReference`（引用 `project-model` 公共定义）、部署目标、适配器引用、资源需求/引用、步骤引用。
- `release-manifest.schema.json`（`kaiwu.release-manifest/1`）：不可变发布物清单（`releaseId`、产物摘要、宿主能力要求）。
- `deployment-manifest.schema.json`（`kaiwu.deployment-manifest/1`）：一次部署/回滚意图（`kind: deploy|rollback`、步骤计划、资源需求、目标环境）。
- `cleanup-plan.schema.json`（`kaiwu.cleanup-plan/1`）：清理计划（步骤、资源归属标签、原始部署三元组 `cleanupOf`）。
- `adapter-descriptor.schema.json`（`kaiwu.deploy-adapter/1`）：适配器权限目录、破坏性操作标记与凭据覆盖要求。
- `deployment-authorization.schema.json`（`kaiwu.deployment-authorization/1`）：内嵌 `authorization-record` 审批，绑定区 `deployBinding` / `rollbackBinding` / `cleanupBinding` 三选一。
- `deployment-event.schema.json`（`kaiwu.deployment-event/1`）：事件信封 `seq / type / at / actor / data / prevEventDigest / eventDigest`（无 `schema` 字段），首事件 `prevEventDigest` 必须为 `null`；24 种事件类型，各 `data` 严格禁止额外字段。
- `deployment-record.schema.json`（`kaiwu.deployment-record/1`）：事件投影得到的部署记录，终态字段写入后不可变。
- `deployment-reconciliation.schema.json`（`kaiwu.deployment-reconciliation/1`）：对账投影；`effectiveOutcome` 为终态枚举或 `null`（非终态为 `null`）。
- `deployment-anchor.schema.json`（`kaiwu.deployment-anchor/1`）：锚点（`git-evidence-pr|ci-attestation|host-tag|external`）。
- `versions.json`：9 份业务 Schema 的 `current / deprecated / removed` 状态。

## 摘要规则

基于 `host-capability/src/canonical.ts` 的 RFC 8785（子集）规范化 JSON 与 SHA-256，输出 `sha256:<64 hex>`：

- 业务对象摘要（`computeReleaseManifestDigest`、`computeDeploymentManifestDigest`、`computeCleanupPlanDigest`、`computeBindingDigest`）剥离对象自身摘要字段后计算；`verify*Digest` 重算比对。
- `computeStepPlanDigest(steps)` 只对步骤数组计算。
- `computeEventDigest(event)` 覆盖 `seq / type / at / actor / data / prevEventDigest` 并排除 `eventDigest` 自身。
- 清理预授权派生（`cleanupPreauthWithinParent`）：派生 `cleanupPermissions / destructiveOps` 必须是父 `cleanup` 条款子集，且派生 binding 有效期不晚于父 `cleanup` 条款 `expiresAt`，父 `cleanup.expiresAt` 本身不得晚于父授权 `binding.expiresAt`。

## API（`src/index.ts`）

- 校验：`validateReleaseManifestSchema/validateReleaseManifest`（`RELEASE_DIGEST_MISMATCH`、未知宿主能力键 `RES_UNKNOWN_*`）、`validateDeploymentManifestSchema/validateDeploymentManifest`（`MANIFEST_DIGEST_MISMATCH`）、`validateCleanupPlanSchema/validateCleanupPlan`（`CLEANUP_PLAN_DIGEST_MISMATCH`、`CLEANUP_NOT_AUTHORIZED`、`CLEANUP_OF_MISMATCH`、`RESOURCE_NOT_OWNED_BY_DEPLOYMENT`）、`validateDeployAdapterDescriptor`（`DUPLICATE_PERMISSION_ID`、`CREDENTIAL_COVERAGE_MISSING`）、`validateDeploymentRecordSchema / ReconciliationSchema / EventSchema / AnchorSchema / AuthorizationSchema`（Schema 错 `INVALID_SCHEMA`）。
- 授权（`src/authorization.ts`）：`validateDeploymentAuthorization`、`authorizeDeploymentRequest`、`validateRollbackTarget`、`checkStepAuthorization`、`authorizeCleanupExecution`。核心错误码：`AUTH_BINDING_MISMATCH`、`AUTH_SCOPE_MISMATCH`、`AUTH_REVOKED`、`AUTH_EXPIRED`、`CLEANUP_NOT_AUTHORIZED`、`CLEANUP_PREAUTH_EXPIRES_AFTER_PARENT`、`EVENT_FIELD_NOT_APPLICABLE`、`EVENT_FIELD_REQUIRED_IN_STATE`、`OP_NOT_AUTHORIZED`、`OP_DESTRUCTIVE_NOT_GRANTED`、`UNKNOWN_PERMISSION`、`PRIVILEGE_ESCALATION_BLOCKED`、`STEP_PLAN_MISMATCH`、`ROLLBACK_TARGET_NOT_ACTIVE`。每个 step 执行前都重新验证授权（执行期收窄立即生效，扩权拒绝）；回滚步骤缺少 `rollbackTarget` 上下文按 `ROLLBACK_TARGET_NOT_ACTIVE` fail-closed。
- 链校验（`src/chain.ts`）：`verifyDeploymentChain(events, anchors?, { otherChainEvents? })` 返回 `chainValid / errors / codes / warnings / head / anchors / truncationDetected / forkDetected / level / unanchored`。`prevEventDigest` 与上一事件**按内容重算的摘要**比对：篡改中间事件既报 `EVENT_DIGEST_MISMATCH`，也让下一事件报 `PREV_DIGEST_MISMATCH`。其他错误码：`EMPTY_CHAIN`、`SEQ_DUPLICATE`、`SEQ_GAP`、`FORK_DETECTED`、`TRUNCATED_BELOW_ANCHOR`、`ANCHOR_AHEAD_OF_LOG`、`ANCHOR_MISMATCH`；警告 `UNANCHORED`。匹配锚点 `level=1`，含匹配 `ci-attestation` 锚点 `level=2`。
- 投影（`src/projection.ts`）：`projectDeployment(events, { followUpOutcomes?, followUpKinds? })` 纯函数返回 `{ record, reconciliation }`。终态后的非 post-terminal 事件抛 `PROJECTION_INVARIANT_VIOLATION`；`updatedAt` 取最后事件 `at`；`record.terminalReason` 记录失败/取消/对账终态原因（`remote-succeeded-during-cancel`、`reconcile-timeout`、`reconcile-no-data`、`reconciled-failed` 等）；`validation-failed` 在 `requested/authorized` 阶段结束为 `rejected`（T2/T6），在 `started/cancelling` 结束为 `failed`（T7）；`authorization-invalid` 在 `requested/authorized` 按 reason 结束为 `expired`（expired）或 `rejected(AUTH_*)`，在 `started/cancelling` 结束为 `failed(AUTH_*)`；`lateEvidence` 只收录已核实且未被 `evidence-rejected` 拒绝的证据，投影差异码覆盖 `TERMINAL_FAILED_BUT_REMOTE_SUCCEEDED`、`TERMINAL_SUCCEEDED_BUT_REMOTE_GONE`、`TERMINAL_CANCELLED_BUT_REMOTE_SUCCEEDED`、`ORPHAN_RESOURCES`；`adopted` 只取最新已核实迟到证据，`remediated` 的 `effectiveOutcome` 取 `followUpOutcomes[followUp[0]]`（缺省回退 `attempt.status`）；终态尝试字段 `attempt.status / terminalSeq / terminalEventDigest` 不因后续对账事件改变。
- 状态机（`src/state-machine.ts`）：`appendDeploymentEvent(events, draft, context)` 为不修改入参的 compare-and-append：调用方只提供 `type / at / actor / data`，内部计算 `seq / prevEventDigest / eventDigest` 并执行 Schema 与语义守卫，失败零写入。
  - 幂等：`requested` 同 `idempotencyKey` 同 payload 返回原事件流（`idempotent:true`），同 key 不同 payload 返回 `IDEMPOTENCY_KEY_REUSED`；同一 `(releaseId, executionTargetId, environment)` 存在非终态 deploy/rollback 时返回 `CONFLICT_ACTIVE_DEPLOYMENT`。
  - `cleanup` 不可取消（`EVENT_FIELD_NOT_APPLICABLE`）；`cleanup` requested 携带部署字段、deploy/rollback requested 携带清理字段同样拒绝。
  - `remote-succeeded` 在 `cancelling` 必须带 `observedDuringCancel:true`，非 `cancelling` 携带该字段拒绝；证据缺失或摘要不匹配 `EV_UNVERIFIED`（不落盘，harness 可转记 `in-doubt` 走 T13）。
  - 终态后仅允许 `late-evidence-arrived`、`reconciliation-evaluated`、`reconciliation-decided`、`evidence-rejected`、`anchor-recorded`、`note`（其余 `EVENT_NOT_ALLOWED_AFTER_TERMINAL`）；`anchor-recorded` 的 `anchoredSeq` 不得超过当前最后序号（超限 `ANCHOR_AHEAD_OF_LOG`）。
  - `in-doubt` 下 `reconciliation-evaluated` 受窗口约束：窗口长度优先取 `in-doubt.data.timeoutMs`，缺省回退 `context.reconcileWindowMs`，再缺省 0；窗口内 `RECONCILE_WINDOW_OPEN`；窗口到后 `observedReality=unknown` 结束为 `unknown-orphan`，否则 `requiredAction=close` 结束为 `timed-out`。
  - `reconciliation-decided`：`dismissed` 必须由 `actor.kind=human` 给出且带 `approvedBy`（`EVENT_FIELD_REQUIRED_IN_STATE`）；`adopted` 需至少一条已核实 `lateEvidence`（`EV_UNVERIFIED`）；`remediated` 需 `followUpDeploymentId` 或非空 `followUp[]`（`FOLLOWUP_REQUIRED`）。
  - 终态 `reconciliation-evaluated{discrepancy:none, requiredAction:no-action}` 自动追加系统 `reconciliation-decided{decision:'no-action', actor:system}`。
  - `context` 含 `now`、`authorization`、`parentAuthorization`、`adapter`、`steps`、`evidence`、`activeDeployments`、`originalDeployment`、`rollbackTarget`、`reconcileWindowMs`；缺失必需授权/证据/回滚目标状态时 fail-closed。

## 冻结语义边界

- `requested.data` 必带 `deploymentId`（事件流、授权绑定与资源标签依赖它；架构 §6.2 公共字段清单未单列，已在契约中固定）。
- `authorization-bound` / `started` / `step-started` 的授权判定由本包纯函数执行：授权过期/撤销/绑定不符时不落该事件，由 harness 追加 `authorization-invalid` 或 `validation-failed` 形成终态；执行失败时 `validation-failed` 的 `code` 记入 `record.terminalReason`。
- `authorization-invalid` 在 `started/cancelling` 后按 `failed` 结束（`AUTH_EXPIRED` / `AUTH_REVOKED` / `AUTH_*`）；`validation-failed` 在 `started/cancelling` 后按 `failed` 结束（T7）。
- 事件信封无 `schema` 字段；`reconciliation` 非终态 `effectiveOutcome=null`；`followUp` 在决策仅给 `followUpDeploymentId` 且未注入 `options.followUpKinds` 时默认归类为 `cleanup`，消费者应显式提供 `followUpKinds` 与 `followUpOutcomes`。
- 时钟：所有时间判定通过 `context.now` 注入固定时钟；未传时 `resolveNow` 回退 `Date.now()`，生产调用方必须显式传入，测试必须注入固定时间。本包不联网、不写盘、不读取真实宿主。

## 测试与夹具

- `fixtures/valid/`：`release-manifest.json`、`deployment-manifest.json`、`cleanup-plan.json`、`adapter-descriptor.json`、`deployment-authorization.json`。
- `fixtures/invalid/`：摘要篡改、授权绑定篡改、清理绑定混入部署字段、适配器凭据覆盖缺失等六份负例。
- `tests/schema.test.ts`：EV-10 / SM-23 摘要自排除与篡改、release 未知宿主能力键、cleanup 资源归属、adapter 描述、授权绑定字段矩阵、事件密封。
- `tests/authorization.test.ts`：TA-01..TA-21 授权/执行边界矩阵（过期、撤销、扩权、破坏性 op、stepPlan、rollback 复用/目标、cleanup 归属/预授权/父授权期限边界、adapter 覆盖）。
- `tests/state-machine.test.ts`：SM-01..SM-22 状态机与迟到证据矩阵、EV-08 迟到证据拒收与审计、cleanup/rollback 独立记录流、`PROJECTION_INVARIANT_VIOLATION` 守卫。
- `tests/chain.test.ts`：EV-01..EV-07、EV-09、EV-10 链校验、篡改/删除/截尾/分叉、锚点等级与备份恢复逐字节一致。
- 类型生成：`platform/tools/generate-contract-types.ts` 已登记本包；`npm run contracts:generate` 产出 `types/schema-literals.generated.ts`，`npm run contracts:check` 验证一致；`资产版本清单.json` 与 `能力资产目录.json` 已登记 `deployment 0.1.0`。
