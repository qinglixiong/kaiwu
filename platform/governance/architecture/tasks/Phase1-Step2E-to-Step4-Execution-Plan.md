# Phase 1 / Step 2E → Step 3 → Step 4 — 连续多步施工任务书（S03 投影 + S04 运行时契约 + S03×S04 联合校验）

> 状态：DESIGN FROZEN — ready for execution
> 架构角色：AI 技术主控（Technical Orchestrator）
> 基线：`main` @ `8139a05cd18bff8e63160f3e6845658b063d629d`（工作区干净；PR `#35 → #36 → #38 → #40 → #43` 已全部合并；0 个 open PR）
> 交付模式：**单分支、单 PR 直达 `main`**（遵循主线治理规范；禁止创建多层 stacked PR 或临时 CI PR）
> 适用范围：仅 `platform/public/contracts/project-model/`、`platform/public/contracts/capability-contract/`（含其文档与测试）；如需新增极薄的联合校验模块，放在 `platform/public/contracts/project-model/` 内（复用 `capability-contract` 公开导出，不得形成循环依赖）或新增 `platform/public/contracts/contract-integration/`（**首选在 `capability-contract` 与 `project-model` 间单向依赖或新增纯校验文件，具体见第 5 节**）。

---

## 0. 为什么把 Step 2E + Step 3 + Step 4 合并为一份长程任务包

本任务包面向**低频高价值主控协作模式**设计：
- 架构边界、公共语义与验收门禁在此一次性冻结；
- 执行 AI 可在一个连续交付周期内自主完成 **Step 2E → Step 3 → Step 4**，无需每做完一个子步骤就停下来等待主控裁决；
- **内部可并行，外部单 PR 集成**：Step 2E 与 Step 3 目录完全不相交，执行 AI 可调度子代理并行施工，最后集中集成、补齐 Step 4、一次性跑完整验证并提交一个 PR 到 `main`。

### 唯一触发回找主控（停止并升级）的条件
只有遇到以下情况才暂停并回报主控，其余常规实现细节由执行 AI 自行核实并决定：
1. 现有 Draft 2020-12 JSON Schema 存在真正阻断实现的字段缺失或矛盾（不得擅自修改 Schema 兼容语义）。
2. 出现必须改动 `shared/diagnostic.schema.json`、`package.json`、`tsconfig.json` 或根 CI 的情况。
3. 出现循环依赖、越界权限、或发现已有契约/实现与 `最终顶层架构定稿与完整施工总令.md` 冲突。

---

## 1. 已核实基线（不得重复施工）

以下均已合并进 `main`（`8139a05`），直接复用，不重写：
- **Step 1（Schemas）**：`shared`、`project-model`、`capability-contract`、`execution-evidence`、`project-context-snapshot` 的 Draft 2020-12 Schema、生成类型、`fixtures/` 与 `tests/schema.test.ts`。
- **Step 2A（S03 Manifest Loader）**：`parseProjectManifest`、`validateProjectManifest`、`loadProjectManifest`。
- **Step 2B（S03 Semantic Graph）**：`analyzeProjectManifest`、`ProjectGraph`。
- **Step 2C（S03 Location Resolver）**：`resolveProjectLocations`、`excludedProjectRoots`、portable glob、symlink/casing 安全校验。
- **Step 2D（S03 Workspace Resolver）**：`parseWorkspaceManifest`、`validateWorkspaceManifest`、`analyzeWorkspaceManifest`、`resolveWorkspace`、统一 `ResolutionBudget` + `createBudgetUsage`、成员级/项目级诊断归属、`projectRootExclusions`。

**当前明确缺口（本任务包目标）**：
1. **Step 2E**：`project-model/src/` 尚无 `S03-M5 Engineering Facts Projection`（只读工程事实投影 API）。
2. **Step 3**：`capability-contract/` 尚无 `src/` 目录（只有 `schemas/`、`types/`、`fixtures/`、`tests/schema.test.ts`）。其 `README.md` 明确列出的 Step 3 职责（交叉引用完整性、状态机可达性、幂等/副作用一致性、版本差异分类、规范化 Conformance 比较）均待实现。
3. **Step 4**：尚无 S03 × S04 联合校验（校验 `Project.capabilityRefs` 与 `Module.provides`/`Module.consumes` 对真实 `CapabilityContract` 的存在性、版本匹配、方向一致性，且确保不复制 Contract 正文）。

---

## 2. 总体并行与依赖 DAG

```text
Track A (Step 2E): project-model/src/projection.ts + tests/projection.test.ts   ──┐
                                                                                   ├──▶ Track C (Step 4): S03 × S04 联合校验 + tests ──▶ 集成验证 ──▶ 单 PR → main
Track B (Step 3):  capability-contract/src/* + tests/*.test.ts                  ──┘
```

- **Track A** 与 **Track B** 无任何共享文件，可并行开发。
- **唯一写入者原则**：
  - `platform/public/contracts/project-model/src/index.ts` 与 `README.md`：Step 2E 完成后由执行 AI 统一集成更新。
  - `platform/public/contracts/capability-contract/src/index.ts` 与 `README.md`：由 Track B 写入者独占。
  - Step 4 在 Track A 与 Track B 完成后再接线，避免并行冲突。
- **严格禁止顺手触碰**：
  - 不修改任何现有 `.schema.json` 或 `*.generated.ts`（除非发现阻断性 Bug 并先升级主控）。
  - 不修改 `platform/public/test-suites/project-gate/`、`templates/`、`platform/tools/`（留给 Step 6）。
  - 不创建根 `kaiwu.project.json`（留给 Step 5 真实消费者试点）。
  - 不实现 S12 `ProjectContextSnapshot` assembler 或 S13 进程隔离 `ConformanceRunner`。

---

## 3. Step 2E — S03 Engineering Facts Projection（Track A）

### 3.1 目标与定位
实现 `S03-M5`：从已验证/已分析的 `ProjectManifest`（以及可选的 `ResolvedLocations` / `ProjectGraph`）派生**纯内存、确定性、深层冻结、带溯源**的只读工程事实投影，供 S12 上下文组装器、CLI 或 Studio 消费。

### 3.2 边界与非目标
- **只读派生**：不得修改输入对象；不得写回 Manifest；不得执行 IO、Git、环境变量读取、命令执行或网络请求。
- **不是 S12 Snapshot**：不包含任务 scope、用户意图、产品决策、AI 建议或执行证据；`project-model` 不得依赖 `project-context-snapshot`。
- **所有字段带确定性排序**：所有数组按稳定 ID/字典序排序，输出必须 `Object.freeze`（深层冻结）。
- **必须保留溯源信息**：每条/整份投影保留 `sourceRef`（如 `kaiwu.project.json`、`pointer`）、`manifestRevision` 或 `contentDigest`（若调用方传入，可选；不强制引入新 npm 依赖，可用 Node `node:crypto` SHA-256 或纯确定性 canonical 串）及 `observedAt`（**必须由调用方显式传入或省略，严禁内部隐式调用 `new Date()`**，以保证纯函数确定性）。

### 3.3 建议新增/修改文件
- 新增 `platform/public/contracts/project-model/src/projection.ts`
- 新增 `platform/public/contracts/project-model/tests/projection.test.ts`
- 修改 `platform/public/contracts/project-model/src/index.ts`（导出新 API 与类型）
- 修改 `platform/public/contracts/project-model/README.md`（简短补充 Projection API 说明）

### 3.4 公共 API 契约（可微调类型名以贴合现有 `project-model` 风格，但语义必须一致）
```ts
export interface ProjectProjectionOptions {
  /** 调用方显式提供的来源标签，默认 'kaiwu.project.json' */
  sourceRef?: string;
  /** 调用方显式提供的摘要/修订标识；内部不读取文件系统、不隐式调 Date.now() */
  manifestDigest?: string;
  /** 调用方显式提供的 RFC 3339 UTC 观测时间 */
  observedAt?: string;
  /** 可选：来自 Step 2C resolveProjectLocations 的已解析结果 */
  locations?: ResolvedLocations;
}

export interface EngineeringFactsProjection {
  readonly schema: 'kaiwu.engineering-facts-projection/1';
  readonly project: {
    readonly projectId: string;
    readonly name: string;
    readonly kind: string;
    readonly workspaceRef?: { readonly workspaceId: string };
    readonly repository?: { readonly canonicalUrl: string; readonly observedCommit?: string };
  };
  readonly provenance: {
    readonly sourceRef: string;
    readonly manifestDigest?: string;
    readonly observedAt?: string;
  };
  readonly sourcePolicy: readonly {
    readonly language: string;
    readonly locationId: string;
    readonly extensions: readonly string[];
  }[];
  readonly modules: readonly {
    readonly moduleId: string;
    readonly name: string;
    readonly kind: string;
    readonly locationIds: readonly string[];
    readonly provides: readonly string[];
    readonly consumes: readonly string[];
    readonly entrypoints: readonly string[];
  }[];
  readonly packages: readonly {
    readonly packageId: string;
    readonly moduleIds: readonly string[];
    readonly manifestLocationId?: string;
  }[];
  readonly locations: readonly {
    readonly locationId: string;
    readonly role: string;
    readonly path: string;
    readonly status?: string;       // 仅在传入 ResolvedLocations 时填充
    readonly fileCount?: number;    // 仅在传入 ResolvedLocations 时填充
  }[];
  readonly capabilityRefs: readonly {
    readonly refId: string;
    readonly capabilityId: string;
    readonly contractVersion: string;
    readonly role: 'provides' | 'consumes';
  }[];
  readonly commandDeclarations: readonly {
    readonly commandId: string;
    readonly runnerRef: string;
  }[];
  readonly dependencyGraph: ProjectGraph;
}

export function projectEngineeringFacts(
  manifest: ProjectManifest,
  options?: ProjectProjectionOptions,
): Result<EngineeringFactsProjection>;
```
要求：
- 内部先调用 `analyzeProjectManifest(manifest)`；若存在 error diagnostic，直接透传失败（不返回部分投影）。
- 如果 `manifest` 中实际字段结构与上述示意存在细微差异，以 `platform/public/contracts/project-model/schemas/project.schema.json` 与 `src/analyze.ts`、`src/graph.ts` 为准，保持真实类型安全，不得使用 `any`。
- `location` 若传入了 `options.locations`，检查 `projectId` 是否匹配（不匹配返回 error diagnostic）。

### 3.5 Step 2E 必测用例
1. 合法 ProjectManifest 产出深层冻结的投影，包含 `project`、`provenance`、`modules`、`packages`、`locations`、`capabilityRefs`、`dependencyGraph`。
2. 确定性测试：两次相同输入（含相同 `options`）产出深层完全相等的对象，数组顺序不受输入排列影响。
3. 无隐式时间/IO：不传 `observedAt` 时输出不包含随机时间戳。
4. 传入 `ResolvedLocations` 时正确合并 `status`/`fileCount`；`projectId` 不匹配时返回 error。
5. 无效 Manifest（如 `analyzeProjectManifest` 失败）直接返回 error，无部分投影。
6. 原输入 `manifest` 不被修改。

---

## 4. Step 3 — S04 Capability Contract 运行时校验与 Conformance 评估（Track B）

### 4.1 目标与定位
补齐 `platform/public/contracts/capability-contract/src/`，实现 Schema 之后的**全部纯内存语义校验、引用解析、版本差异建议分类、以及 Conformance 期望值规范化比较**。

### 4.2 边界与非目标
- **纯内存、无副作用**：不执行实现代码、不启动子进程、不读环境变量、不联网拉取 `schemaRef`、不持久化 Evidence。
- **遵循已有 Shared `Result<T>` 与 `Diagnostic`**：复用 `platform/public/contracts/shared/src/ajv.ts`（或与 `project-model` 一致的 Ajv2020 + `Result` 模式）。
- **无新增外部依赖**：使用现有 `ajv`、`ajv-formats`、`node:crypto`（如需摘要）与标准 ECMAScript；不引入新 npm 包。

### 4.3 建议新增/修改文件
- 新增 `platform/public/contracts/capability-contract/src/`:
  - `parse.ts`：`parseCapabilityContract(source: string)`、`parseConformanceSuite(source: string)`
  - `validate.ts`：`validateCapabilityContract(value: unknown)`、`validateConformanceSuite(value: unknown)`（Ajv2020 结构校验）
  - `analyze.ts`：`analyzeCapabilityContract(contract: CapabilityContract)`（交叉引用、状态机可达性、幂等/副作用/可移植性一致性、返回**全部可恢复 diagnostics**，不在首个错误处停止）
  - `version-diff.ts`：`classifyContractDiff(previous: CapabilityContract, next: CapabilityContract)`（产出 `patch | minor | major` **建议** + 变更原因列表，明确标记为 advisory，不替代架构审查）
  - `conformance.ts`：
    - `validateSuiteAgainstContract(contract, suite)`（校验 `capabilityId`/`contractVersion` 匹配、`operationRef`、`given.initialState`、`then.errorCode`、`then.finalState`、`then.emittedEvents`、`then.effectsObserved` 全部引用存在于 contract）
    - `evaluateConformanceCase(expectedCase, actualResult)`（按 `comparisonProfile` 做规范化数据比较，返回通过/失败与具体差异诊断；**不含任意代码执行**）
  - `index.ts`：统一导出全部公开函数与类型
- 新增 `platform/public/contracts/capability-contract/tests/`:
  - `loader-and-validation.test.ts`
  - `semantic-analysis.test.ts`
  - `version-diff.test.ts`
  - `conformance.test.ts`
- 修改 `platform/public/contracts/capability-contract/README.md`（更新 Runtime API 与规则说明）

### 4.4 `analyzeCapabilityContract` 必查语义规则（对照设计文档 §23.3）
先建所有 ID 索引（`types`、`operations`、`events`、`errors`、`effects`、`ports`、`states`、`invariants`、`conformance`），再逐项检查并收集全部 diagnostics：
1. **ID 唯一性**：重复的 `operation.id`、`event.id`、`error.code`、`effect.id`、`port.id`、`state.id`、`transition.id`、`invariant.id`、`type` 名称。
2. **引用完整性**：
   - `operation.errors` 引用已定义的 `error.code`；
   - `operation.effects` 引用已定义的 `effect.id`；
   - `event.producerOperationIds` 引用已定义的 `operation.id`；
   - `transition.from` / `transition.to` / `stateModel.initial` 引用已定义的 `state.id`；
   - `transition.trigger` 引用已定义的 `operation.id`；
   - `transition.emittedEvents` 引用已定义的 `event.id`；
   - `transition.effects` 引用已定义的 `effect.id`；
   - `invariant.operationIds` / `stateIds` / `eventIds` 引用对应已定义 ID；且对应 `scope` 要求的范围集合非空；
   - `schemaRef` 必须以 `#/` 开头（内部 JSON Pointer）或为受控静态引用，**拒绝 `http://` / `https://` 动态拉取 URL**。
3. **状态机合法性与可达性**（当 `stateModel.kind === 'finite-state'`）：
   - `initial` 必须存在于 `states`；
   - 从 `initial` 做 BFS/DFS，存在不可达状态报告 diagnostic（warning 或 error，按语义清晰分级并在 README 写明）。
4. **幂等与错误一致性**：
   - 对 `retryable: true` 的错误，若关联的 operation 声明了非幂等且存在副作用，报告明确 warning/error 诊断（避免静默不自洽）。
5. **可移植性一致性**：
   - 若 `portability.level === 'portable'` 且声明了非通用/宿主特定 `port` 或与声明矛盾的约束，产出清晰诊断（先核实 `common.schema.json` 中 `port` 与 `effect` 的实际枚举值后再编码判定逻辑）。
6. **确定性 & 冻结**：返回结果深层冻结，diagnostics 按稳定顺序排列（如 `pointer` → `code`）。

### 4.5 `classifyContractDiff` 必查规则（对照设计文档 §23.4）
- **major**：删除/重命名 operation、event、error、effect、port、state；收紧必填/改变现有输入输出 `schemaRef` 或类型定义；改变 `mode`、`idempotency`、`ordering`、`stateChanged`、`retryable`、`reversible` 或状态转换语义；收紧 `portability.level` 或新增 required port。
- **minor**：新增可选 operation / event / error / effect / port / state / transition / optional field 且不破坏既有引用。
- **patch**：仅变更 `metadata` 描述性字段、`conformance` 说明或无行为变化的注解。
- 必须返回 `{ classification: 'patch' | 'minor' | 'major', advisory: true, reasons: readonly DiffReason[] }`。

### 4.6 Step 3 必测用例
- 复用现有 3 个 valid 夹具（`capability-stateless.json`、`capability-stateful.json`、`capability-with-effects.json`）与 `conformance-suite-basic.json`，**全部必须通过** `parse → validate → analyze`。
- 覆盖每类语义错误：重复 ID、悬空引用（error/effect/event/state/operation/invariant）、状态机不可达状态、非法 HTTP `schemaRef`、幂等/副作用冲突。
- 覆盖 `version-diff`：无变化（patch）、新增 operation（minor）、删除 operation / 改 error retryable / 新增 required port（major）。
- 覆盖 `conformance`：suite 与 contract 版本不匹配、引用未知 operation/error/state、`evaluateConformanceCase` 通过/失败（output 不匹配、errorCode 不匹配、多余/缺失 emittedEvents 或 effectsObserved、finalState 不匹配）。
- 确认一次失败能收集**多条**可恢复 diagnostics，不在第一个错误处中断。

---

## 5. Step 4 — S03 × S04 联合校验（Track C）

### 5.1 目标与定位
验证 S03 `ProjectManifest` 与 S04 `CapabilityContract` 集合之间的跨体系引用一致性，**同时严守边界**：`ProjectManifest` 只存轻量 `capabilityRefs`（`refId`、`capabilityId`、`contractVersion`、`role`），不复制 Contract 正文。

### 5.2 依赖方向与放置位置
- `platform/public/contracts/capability-contract/` **不得**依赖 `project-model`（S04 是被 S03 引用的下层语义契约）。
- 在 `platform/public/contracts/project-model/` 中新增纯校验模块（单向依赖 `capability-contract` 的公开导出/类型）：
  - 新增 `platform/public/contracts/project-model/src/capability-links.ts`
  - 新增 `platform/public/contracts/project-model/tests/capability-links.test.ts`
  - 从 `project-model/src/index.ts` 导出
- 确认无循环依赖（`project-model` → `capability-contract` → `shared`）。

### 5.3 公共 API 契约
```ts
export interface ProjectCapabilityLinkOptions {
  /** 调用方显式提供的已知 CapabilityContract 集合（不执行文件系统搜索或网络拉取） */
  contracts: readonly CapabilityContract[];
}

export interface ProjectCapabilityLinkReport {
  readonly projectId: string;
  readonly references: readonly {
    readonly refId: string;
    readonly capabilityId: string;
    readonly contractVersion: string;
    readonly role: 'provides' | 'consumes';
    readonly status: 'resolved' | 'missing' | 'version-mismatch';
    readonly moduleIds: readonly string[];
  }[];
  readonly provides: readonly string[];
  readonly consumes: readonly string[];
}

export function validateProjectCapabilityLinks(
  manifest: ProjectManifest,
  options: ProjectCapabilityLinkOptions,
): Result<ProjectCapabilityLinkReport>;
```

### 5.4 必查联合规则
1. **Contract 存在性**：`manifest.capabilityRefs` 中每个 `capabilityId` 是否在 `options.contracts` 中存在（缺失 → error diagnostic，注明 `pointer=/capabilityRefs/<index>` 和 `subjectRef=<refId>`）。
2. **版本精确匹配**：存在同名 `capabilityId` 但 `contractVersion` 不匹配时 → error diagnostic（明确列出期望版本与实际可用版本）。
3. **Module 方向一致性**：
   - 若某 `module.provides` 引用了 `refId`，对应 `capabilityRefs` 项的 `role` 必须为 `'provides'`（否则 error）。
   - 若某 `module.consumes` 引用了 `refId`，对应 `capabilityRefs` 项的 `role` 必须为 `'consumes'`（否则 error）。
   - 若某 `module.provides` / `module.consumes` 引用了不存在的 `refId`（交由 `analyzeProjectManifest` 校验，不重复造第二套规则；可通过先调 `analyzeProjectManifest` 复用）。
4. **重复 Contract 输入保护**：若 `options.contracts` 中出现重复的 `(capabilityId, contractVersion)`，返回 error diagnostic。
5. **不复制正文**：输出 `ProjectCapabilityLinkReport` 只含 ID、版本、角色、状态与关联 `moduleIds`，不得内嵌 Contract 的 `operations`/`types`/`stateModel`。
6. **确定性 & 深层冻结**：全部数组按稳定键排序并冻结。

### 5.5 Step 4 必测用例
- 合法项目同时 `provides` 与 `consumes` 两个不同能力契约（复用 Step 3 的真实夹具）。
- 缺失契约 → `missing` 诊断。
- 版本不匹配 → `version-mismatch` 诊断。
- 方向错误（`module.provides` 指向 `role: 'consumes'` 的 refId，反之亦然）→ error 诊断。
- 重复 `(capabilityId, contractVersion)` 输入 → error 诊断。
- 输出断言不含 `operations`/`stateModel` 等 Contract 正文字段。

---

## 6. 验证门禁与交付纪律

1. **分支与 PR**：
   - 从最新 `main`（`8139a05`）切出单一短期分支，例如 `implementation/phase1-step2e-3-4-2026-12-26`。
   - 仅提交**一个正式 PR**，base 为 `main`，不得创建验证型临时 PR 或 stacked PR。
2. **分步自测（执行中）**：
   - Track A：`node --test "platform/public/contracts/project-model/tests/*.test.ts"`
   - Track B：`node --test "platform/public/contracts/capability-contract/tests/*.test.ts"`
   - Track C：同上两者 + `node --test "platform/public/contracts/project-model/tests/capability-links.test.ts"`
3. **集成全量校验（提 PR 前必跑一次）**：
   - `npm run typecheck`
   - `npm test`
   - `npm run check:docs`
   - `npm run contracts:check`
   - （如环境支持）`npm run check:fast` 或 `npm run check`
4. **提交后检查**：
   - 核实 PR CI 绿灯且对应最新 head SHA。
   - 清理过程中产生的临时文件或多余分支。
   - 交付报告必须包含：PR 链接、base/head SHA、新增/修改文件清单、每条实际命令与退出码/用例数、未验证项、风险与回滚方式（单分支回退）。
   - **区分“已实现”“本地测试通过”“CI 通过”“主控验收通过”**；在未得到用户确认前不自行 merge PR。

---

## 7. 完成后的下一步（给用户和后续规划用，本任务包不执行）
本 PR 合并后，Phase 1 将仅剩收官阶段：
- **Step 5**：平台仓库根目录创建真实 `kaiwu.project.json`（首个真实消费者）+ 至少 2 个异构项目样板 + 1 个跨语言（TS + Python）Conformance 一致性样例。
- **Step 6**：`project-gate` / 模板 / `project-context` CLI 切换到新模型并退役旧入口。
- 之后进入 **Phase 2（S05/S06 可移植核心与 Vue/React/原生 Web Binding 最小闭环）**。
