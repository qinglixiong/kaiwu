# project-model

> Consumer: public · Kind: contracts · Version: 0.1.0

## Responsibility

Authoritative S03 Project and Workspace engineering declarations. This package describes project structure and references; it does not own Product Intent, AI task context, Technology Profile definitions, execution records, or asset lifecycle.

## Normative schemas

- `schemas/project.schema.json` — `kaiwu.project/1`
- `schemas/workspace.schema.json` — `kaiwu.workspace/1`
- `schemas/versions.json` — schema 版本注册表（`current` / `deprecated` / `removed`）

### 版本协商（0.2.0 起）

校验前先按注册表协商 `schema` 字段，三种结果各有专属诊断，避免使用者把「版本不认识」误当「字段写错」：

| 声明版本 | 结果 | 诊断 |
|---|---|---|
| 未声明 | 交给 Schema 报必填 | `INVALID_SCHEMA`（`/schema`） |
| 注册表 `current` | 正常校验 | 无 |
| 注册表 `deprecated` | 仍按该版本校验 | `SCHEMA_VERSION_DEPRECATED`（warning，带 `replacement` 与 `migrateTo`） |
| 注册表 `removed` 或不在表内 | 拒绝，告出支持清单 | `SCHEMA_VERSION_UNSUPPORTED`（error，message 同时给「收到什么」与「支持哪些」） |

新增一个版本 = **只改 `schemas/versions.json`**（`PROJECT_SCHEMA_VERSIONS` 直接由该文件反序列化，不存在第二份人工副本）+ 放 schema 文件 + 在 `validate.ts` 的 `SCHEMAS_BY_FILE` 里加一行静态 import（否则打包器不会把该文件带进产物，取校验器时会显式报「未随包提供」）。协商与分派逻辑都不改。

## Rules

- JSON Schema Draft 2020-12 is the normative structural contract.
- Cross-reference integrity and module dependency graphs are handled by the pure in-memory semantic analysis API in Step 2B. Step 2A loads only the fixed Project Manifest file; Step 2C resolves declared Locations against the filesystem through an explicit, bounded, read-only API.
- No legacy schema reader, dual-write path, or compatibility alias is provided.


## Core / loader layering

- `src/core/**` 是 runtime-neutral 子路径：Manifest 解析、Schema 校验、语义分析、依赖图、Workspace 成员图、能力链接校验、工程事实投影、预算与 portable glob/路径校验，全部不导入 `node:*` 或 Node 内置模块；runtime-neutral 消费者从 `src/core/index.ts` 导入。
- `src/node/**` 是 Node I/O 加载器：`load.ts`、`locations.ts`、`location-walk.ts`、`workspace-path.ts`、`workspace-resolver.ts`、`source-policy.ts`、`identity.ts`、`location-path.ts`（仅 `toNativePath`/`isPathWithin` 使用 `node:path`）。
- `src/index.ts` 是唯一公共包入口，导出 core 与 Node 加载器 API；按 S03/S04 决策**不提供旧模块路径兼容 shim**，原 `src/<module>.ts` 深路径已删除，消费者统一从 `src/index.ts` 或 `src/core/index.ts` 导入。
- 导入门禁：`node platform/public/contracts/project-model/scripts/check-core-imports.ts [--root <dir>] [--json]` 扫描 `src/core/**` 的静态导入/再导出、动态 `import()` 与 `require()`，发现 `node:*` 或 Node 内置模块即退出 1；测试见 `tests/core-boundary.test.ts`。

## Runtime API

`src/index.ts` exports the S03 Project Manifest entry points:

- `generateUuidV7(options?)` generates an offline RFC 9562 UUIDv7 for Project/Workspace identity; IDs are never derived from names, paths or repository URLs.
- `parseProjectManifest(source)` parses JSON text in memory.
- `validateProjectManifest(value)` validates the in-memory object against `kaiwu.project/1`.
- `loadProjectManifest(projectRoot)` reads only `kaiwu.project.json` from an explicit absolute project root, then parses and validates it.
- `analyzeProjectManifest(manifest)` validates Project-local identity/reference integrity and builds the Module dependency graph in memory.

All functions return the Shared `Result<T>` envelope. Expected input and filesystem failures are returned as structured Diagnostics. Loading never executes declared commands, scans project directories, downloads dependencies, or reads environment variables.

`analyzeProjectManifest(manifest)` validates local entity references and returns a deterministic Project Graph. It does not scan files, download external dependencies, or validate external owner-managed records.

- `resolveProjectLocations(projectRoot, manifest, budget, options?)` resolves each declared Location, validates Module entrypoints, and maps SourcePolicy language declarations to files. `options.excludedProjectRoots` accepts other explicitly declared Project roots from the containing Workspace; nested roots are normalized by realpath and excluded from parent asset ownership.

The Location Resolver requires an explicit absolute root and a caller-supplied `LocationResolutionBudget` (`maxFiles`, `maxEntries`, `maxDepth`, `maxBytes`). How the unified limits and the shared usage are passed in is defined once under Resolution contracts below. It does not discover Projects from directory names; callers pass the other declared Project roots explicitly. A Location rooted inside an excluded Project fails with `LOCATION_EXCLUDED_ROOT`. It applies the portable Glob subset defined in the architecture specification, checks lexical and realpath containment, rejects symlink escape/cycles and case-colliding entries, and returns deterministic immutable file metadata. It never reads file contents, executes commands, reads environment variables, or downloads dependencies. Optional missing Locations are represented with an explicit `missing` status and warning; inaccessible optional Locations use `unavailable` status. Budget exhaustion and security violations fail without returning partial results.


Workspace Manifest parsing and membership analysis are exposed through `parseWorkspaceManifest`, `validateWorkspaceManifest`, and `analyzeWorkspaceManifest`. Member-scoped diagnostics use the exact `/members/<index>/...` pointer and the corresponding `memberId` as Shared Diagnostic `subjectRef`; Project Manifest structural/semantic diagnostics use `projectId`. Workspace membership paths always identify the owning Project root relative to the Workspace root; an Engineering Package member selects a Package within that Project and does not reinterpret the path as a package directory. Filesystem resolution and cross-Project graph assembly are implemented by `resolveWorkspace(workspaceRoot, budget, options?)`. It reads only the fixed `kaiwu.workspace.json` and each unique member Project's `kaiwu.project.json`, resolves member paths within the Workspace root, validates Project/Package identities, and returns a deterministic immutable Workspace Module Graph. Workspace paths always identify Project roots, including Package members. External Project dependencies remain external; no repository is cloned and no Git checkout state is queried. The caller must provide explicit member, project, path-entry and manifest-byte budgets.


Membership is declared, never discovered: the filesystem only verifies declared member paths (existence, casing, containment, schema shape), a directory that happens to contain `kaiwu.project.json` never becomes a member, and no path pattern is expanded into members.

## Resolution contracts (Steps 2C/2D)

- **Unified budget**: `src/core/budget.ts` defines `ResolutionBudget` as the single set of eight limits: `maxFiles`, `maxEntries`, `maxDepth`, `maxBytes`, `maxMembers`, `maxProjects`, `maxPathEntries`, `maxManifestBytes`. The two resolver contracts are structural `Pick` types of it — `LocationResolutionBudget` is `Pick<ResolutionBudget, 'maxFiles' | 'maxEntries' | 'maxDepth' | 'maxBytes'>` and `WorkspaceResolutionBudget` is `Pick<ResolutionBudget, 'maxMembers' | 'maxProjects' | 'maxPathEntries' | 'maxManifestBytes'>` — so one full `ResolutionBudget` object satisfies either resolver.
  Sharing is explicit caller coordination, never automatic nesting. One logical resolution is coordinated by the caller, who creates a single `BudgetUsage` counter object with `createBudgetUsage()` (`files`, `entries`, `bytes`, `members`, `projects`, `pathEntries`, `manifestBytes`) and passes that same reference into every Resolver call taking part in that resolution: `resolveProjectLocations(root, manifest, budget, { usage })` and `resolveWorkspace(root, budget, { usage })`. Neither Resolver creates, forwards or shares a usage on its own; the Workspace Resolver never passes its usage into Project Location resolution. When `usage` is omitted, each Resolver call creates its own counters, so independent calls do not share a quota.
  Debit semantics are two separate statements. A single debit through `consumeBudget` is atomic: when the remaining quota is insufficient the debit is refused and no counter advances. Consumption that already succeeded is not rolled back if later I/O fails, so a failed resolution can leave the shared counters partly consumed and a retry against the same `usage` resumes with the remainder rather than a fresh quota. `bytes` counts Location file bytes and `manifestBytes` counts Workspace and Project Manifest bytes; they are separate dimensions and are never combined into one number. Because every Resolver call participating in the same logical resolution consumes the same `usage`, no part of that resolution is handed a fresh quota and repeated or recursive resolution cannot bypass a limit.
- **Diagnostic attribution**: a Project is an entity, a member is a reference to it. Member-scoped problems carry `pointer=/members/<index>/<field>` and `subjectRef=<memberId>`; Project-scoped problems keep `subjectRef=<projectId>`. The shared `Diagnostic` schema is unchanged, several members may reference one Project, that Project is loaded once, and each member reference reports its own diagnostics in a deterministic order. `projectRootExclusions(resolved, { exceptProjectId })` returns the declared Project real roots for Step 2C isolation.

## Engineering Facts Projection (Step 2E)

`projectEngineeringFacts(manifest, options?)` derives the read-only S03-M5 Engineering Facts Projection from an already loaded Project Manifest. It is a pure in-memory derivation: no IO, no filesystem or Git probing, no command execution, no environment reads, no network access, and no mutation of the input manifest.

- It first runs `analyzeProjectManifest(manifest)` and returns those diagnostics unchanged when analysis fails, so a projection is never a partial view.
- Every collection is sorted by stable identifiers and the whole result is deeply frozen, so two identical calls with identical options produce deeply equal output regardless of input ordering.
- `options.observedAt` must be an RFC 3339 UTC instant (`YYYY-MM-DDTHH:MM:SS[.fff]Z`) and is never read from the clock; `options.sourceRef` defaults to `kaiwu.project.json` and `options.manifestDigest` is caller-supplied. Empty `sourceRef`/`manifestDigest` and malformed `observedAt` fail with `INVALID_PROJECTION_OPTIONS`.
- `options.locations` merges the Step 2C `ResolvedLocations` status and file count per `locationId`. `ResolvedLocations` carries no Project identity, so the ownership check is membership by `locationId`: a resolved Location that this manifest never declares fails with `PROJECTION_LOCATION_MISMATCH`.
- Field shapes follow `schemas/project.schema.json` rather than the task-book sketch where the two differ: `locations` entries carry `kind`/`path`/`required` in addition to the resolution status, `sourcePolicy` entries carry `languageRefId`/`locationIds`, `packages` carry `kind`, and `commandDeclarations` expose the real `{commandId, purpose, runnerId, runnerVersion, required}` runner reference instead of a flattened string. The `dependencyGraph` member is the same deterministic `ProjectGraph` produced by Step 2B.

## Capability link validation (Step 4)

`validateProjectCapabilityLinks(manifest, { contracts })` validates the S03 × S04 boundary of one Project against an explicit, caller-supplied Capability Contract set. It never searches the filesystem or the network for contracts, and it never copies contract bodies into its report.

- Reference integrity inside the manifest — dangling `refId`, `provides`/`consumes` direction, declaration uniqueness — is owned by `analyzeProjectManifest` and reused; failures are returned unchanged instead of being re-implemented here.
- Cross-system rules: a `capabilityRefs` entry whose `capabilityId` is absent from `contracts` fails with `CAPABILITY_LINK_CONTRACT_MISSING`; a present `capabilityId` without the exact declared `contractVersion` fails with `CAPABILITY_LINK_VERSION_MISMATCH` and lists the available versions; a duplicated `(capabilityId, contractVersion)` input fails with `DUPLICATE_CAPABILITY_CONTRACT_INPUT` so that "which contract wins" never depends on input order.
- The report contains only `refId`, `capabilityId`, `contractVersion`, `role`, `status` (`resolved` / `missing` / `version-mismatch`) and the sorted `moduleIds` that reference it, plus the sorted `provides`/`consumes` capability ids. It is sorted and deeply frozen.
