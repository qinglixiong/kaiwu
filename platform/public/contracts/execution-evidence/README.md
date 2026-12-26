# execution-evidence

> Consumer: public · Kind: contracts · Version: 0.1.0

S13-owned schemas for actual execution/deployment target instances and immutable evidence records. S09 continues to own Technology Target definitions; this package only references them.

Normative schemas:
- `schemas/execution-target-reference.schema.json`
- `schemas/evidence-reference.schema.json`
- `schemas/conformance-result.schema.json`
- `schemas/execution-evidence.schema.json`（`kaiwu.execution-evidence/1`：绑定 commit/head SHA、命令结果、CI 运行与未验证项的执行证据记录）
- `schemas/authorization-record.schema.json`（`kaiwu.authorization-record/1`：批准人、动作、范围与有效期的结构化授权记录）

Validation API (`src/index.ts`, implementation in `src/validate.ts`):
- `checkExecutionEvidence(value)` rejects a `passed` claim without `commitSha`/`executedAt`/passed command results, and rejects a passed CI run without a matching `headSha` and command results (`CI_HEAD_SHA_MISSING`, `CI_HEAD_SHA_MISMATCH`, `CI_COMMANDS_MISSING`, etc.).
- `checkAuthorizationRecord(value, { now? })` rejects missing `approvedBy`/scope/time at schema level, self-approval by an agent/service, `expiresAt <= grantedAt`, not-yet-valid, expired and revoked records.
- `validateExecutionEvidenceSchema` / `validateAuthorizationRecordSchema` perform structural Schema validation only.

CLI: `node platform/tools/evidence-check.ts <file|-> [--kind auto|evidence|authorization] [--now <RFC3339>] [--json]`（退出码 0 通过 / 1 校验失败 / 2 参数或输入错误）。

This package does not implement a Runner, process isolation, execution scheduler, evidence store or query service; it only defines and checks records.
