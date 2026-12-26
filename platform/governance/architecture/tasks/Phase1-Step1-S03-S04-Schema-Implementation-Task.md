# Phase 1 / Step 1 — S03、S04 及跨体系最小契约 Schema 冻结施工任务书

> 状态：ACCEPTED — Step 1 Schema / 类型 / 结构测试通过独立架构验收及最新分支头完整 CI
> 设计权威：`platform/governance/architecture/第一轮-S03-S04-统一工程语义与能力契约详细设计.md`
> 总体架构权威：`platform/governance/architecture/Kaiwu全平台总体体系架构与分阶段建设总蓝图.md`
> 施工基线：main `ad7f1c7ea32aa12329cc8d44138d401d0de9c7a0`
> 唯一施工分支：`implementation/phase1-s03-s04-step1-schemas-2026-12-26`
> 架构负责人：ChatGPT；执行负责人：主执行 AI
> 本任务只完成 Schema/类型/结构测试，不实现解析器、语义校验器、CLI、模板或消费者迁移。

---

## 1. 任务目标

把已经评审并合入 main 的 S03/S04 设计转化为第一批真实、可被机器验证的公开契约：

1. S03：Project Model 的 Project、Workspace、Package、Module、Location、Dependency、SourcePolicy、Profile/Target/Contract/Capability/Asset/Provenance 引用、Command、Environment、Instruction 等结构 Schema。
2. S04：Capability Contract、Operation、Event、Error、Effect、Port、Invariant、State、Concurrency、Determinism、Conformance Suite 等结构 Schema。
3. S12：Project Context Snapshot 的最小结构 Schema；只冻结契约，不实现 Snapshot assembler。
4. S13：ExecutionTargetReference、EvidenceReference、ConformanceResult 的最小结构 Schema；只冻结契约，不实现 Runner 或 Evidence Store。
5. 所有 TypeScript 类型必须由 JSON Schema 派生，不允许手工维护第二套字段定义。
6. 用正反向 fixtures 和 Ajv Draft 2020-12 测试证明结构约束有效。

本步骤的目标是“Schema 可解析、引用可解析、类型可推导、正反例可验证”，不是完成 Project Model 或 Capability Contract 的运行时功能。

## 2. 不可偏离的架构裁决

- 唯一设计来源是上面两份 main 文档；不得重新设计字段、对象边界、owner、版本或状态语义。
- Product 与 Project 严格分离；Project Schema ID 是 `kaiwu.project/1`，不得恢复 `kaiwu.product/2`。
- Workspace 是独立实体；本地同仓成员与外部仓库固定 commit 成员都必须可表达。
- SourcePolicy 表达多语言源码位置映射；不得把 Kaiwu 自身 TypeScript 约定强加给所有项目。
- Project Context Snapshot 归 S12；本步骤只实现 Schema 和类型。
- Capability Contract 归 S04；Asset/Provenance 完整生命周期归 S10；本步骤只实现 Project Model 所需的最小引用字段，不设计通用 Asset Manifest。
- S09 拥有 Profile/Technology Target；S13 拥有 Execution/Deployment Target 实例。Project Manifest 引用 S09 Target，Evidence/Conformance 绑定 S13 ExecutionTargetReference。
- S04 定义 Conformance Suite、测试向量、比较和结果判定；S13 拥有实际隔离 Runner、ExecutionTarget、Evidence 持久化。
- Implementation Descriptor 归 S05；Binding Descriptor 归 S06；Adapter Descriptor 归 S06/S08。本步骤不擅自创建这些 owner 的完整 Schema。
- JSON Schema Draft 2020-12 是结构契约唯一事实源。TypeScript 类型从 Schema 派生。
- 不添加旧格式兼容、双读、双写、legacy parser、deprecated alias、旧 CLI alias 或迁移桥接。
- 不修改现有 Project Gate、模板、产品消费者或旧 Schema；它们在后续 Step 6 统一替换。
- 不引入数据库、服务、消息总线、Agent 或新的运行时依赖。

## 3. 精确文件施工范围

### 3.1 S03 — Project Model

创建：

```text
platform/public/contracts/project-model/
  README.md
  schemas/
    common.schema.json
    project.schema.json
    workspace.schema.json
  types/
    schema-literals.generated.ts
    index.ts
  fixtures/
    valid/
      project-minimal.json
      project-multilingual.json
      workspace-monorepo.json
      workspace-multirepo.json
    invalid/
      project-missing-id.json
      project-invalid-kind.json
      project-unknown-property.json
      project-invalid-source-policy.json
      workspace-invalid-member.json
  tests/
    schema.test.ts
```

Schema 职责：
- `common.schema.json`：ProjectId、WorkspaceId、ModuleId、PackageId、LocationId、ProjectContractRef、CapabilityContractReference、ProfileReference、TargetReference、AssetReference、ProvenanceReference、DependencyEdge、CommandDeclaration、EnvironmentVariableDeclaration、ProjectInstructionReference 等可复用定义。
- `project.schema.json`：完整 `kaiwu.project/1` Project Manifest；包含 SourcePolicy、packages、modules、locations、projectContracts、capabilityRefs、profileRefs、targetRefs、assetRefs、commands、environment、instructionRefs 和 namespaced metadata。
- `workspace.schema.json`：完整 `kaiwu.workspace/1` Workspace Manifest；成员 ref 必须区分 project / engineering-package，并支持本地成员和固定 repository commit 的外部成员。
- 不要把 Project Context Snapshot 放进 S03 Schema；它有自己的 S12 owner。

### 3.2 S04 — Capability Contract

创建：

```text
platform/public/contracts/capability-contract/
  README.md
  schemas/
    common.schema.json
    capability-contract.schema.json
    conformance-suite.schema.json
  types/
    schema-literals.generated.ts
    index.ts
  fixtures/
    valid/
      capability-stateless.json
      capability-stateful.json
      capability-with-effects.json
      conformance-suite-basic.json
    invalid/
      capability-missing-version.json
      capability-invalid-operation.json
      capability-invalid-state-model.json
      capability-invalid-effect-kind.json
      conformance-suite-invalid-case.json
  tests/
    schema.test.ts
```

Schema 职责：
- `common.schema.json`：Operation、Event、Error、Effect、Port、Invariant、State、Transition、Concurrency、Determinism 等共享定义。
- `capability-contract.schema.json`：完整 `kaiwu.capability-contract/1`。
- `conformance-suite.schema.json`：数据型测试向量的结构契约；包含 suite identity/version、capability/contract reference、case、given/when/then 和 comparison profile。
- Conformance Suite 只定义向量，不在本步骤执行测试。

### 3.3 S12 — Project Context Snapshot（仅 Schema）

创建：

```text
platform/public/contracts/project-context-snapshot/
  README.md
  schemas/
    project-context-snapshot.schema.json
  types/
    schema-literals.generated.ts
    index.ts
  fixtures/
    valid/
      task-scoped-snapshot.json
    invalid/
      snapshot-invalid-entry-owner.json
  tests/
    schema.test.ts
```

Schema ID：`kaiwu.project-context-snapshot/1`。

必须遵守：
- Snapshot 由 S12 按任务组装，是只读派生视图，不是第二事实源。
- 包含 projectId、taskScopeRef、revision、generatedAt、assemblerVersion、sourceRefs、engineeringFactsRef、entries、acceptanceRefs、evidenceRefs、assetRefs、profileRefs、capabilityContractRefs 和 taskPlanRef（字段以权威设计文档为准）。
- evidenceRefs 仅保存 `evidenceId + artifactDigest`，不复制完整 Evidence 结果、日志或执行环境。
- sourceRefs 的 revision 或 digest 至少提供一个。
- 本步骤不实现 assembler、上下文检索、裁剪或缓存。

### 3.4 S13 — Execution / Evidence（仅 Schema）

创建：

```text
platform/public/contracts/execution-evidence/
  README.md
  schemas/
    execution-target-reference.schema.json
    evidence-reference.schema.json
    conformance-result.schema.json
  types/
    schema-literals.generated.ts
    index.ts
  fixtures/
    valid/
      execution-target-local.json
      execution-target-remote.json
      evidence-conformance-passed.json
      conformance-result-passed.json
    invalid/
      execution-target-missing-environment-digest.json
      evidence-missing-commit.json
      evidence-missing-artifact-digest.json
      conformance-result-invalid-target.json
  tests/
    schema.test.ts
```

Schema 职责：
- ExecutionTargetReference：引用 S09 TargetReference，并绑定 S13 executionTargetId、不可变 environmentDigest，可选 region。
- EvidenceReference：evidenceId、evidenceKind、subjectRef、subjectVersion、result、commitSha、ExecutionTargetReference、testSuiteRef、executedAt、artifactDigest。
- ConformanceResult：Capability/Contract、Implementation、ExecutionTarget、Suite、commit、result/counts 和 EvidenceReference 的结构化关联。
- passed 结果必须具备完整 subjectVersion、commitSha、targetRef、executedAt、artifactDigest；conformance/test evidence 必须有 testSuiteRef。
- 本步骤不实现 Runner、容器隔离、资源预算、执行调度、Evidence Store 或查询服务。

### 3.5 Shared — Diagnostic / SourceReference

创建：

```text
platform/public/contracts/shared/
  README.md
  diagnostic.schema.json
  source-reference.schema.json
  contract.d.ts
  types/
    schema-literals.generated.ts
    index.ts
  fixtures/
    valid/
      diagnostic.json
      source-reference.json
    invalid/
      diagnostic-invalid-severity.json
      source-reference-missing-revision-digest.json
  tests/
    schema.test.ts
```

职责：
- Diagnostic：统一 Result API 使用的 code、severity、message、JSON Pointer、subjectRef 和 remediation 结构。
- SourceReference：统一 owner、entityRef、revision/digest、observedAt 和 sourceKind；revision 或 digest 至少提供一个。
- S12 Project Context Snapshot 的 sourceRefs 必须引用此共享 Schema，不得在 S12 内复制第二份字段定义。
- Result<T> 是泛型 API envelope；Diagnostic 是可序列化结构契约。

### 3.6 测试基础设施与类型派生

创建：

```text
platform/public/contracts/test-utils/
  ajv.ts
platform/tools/
  generate-contract-types.ts
```

更新：
- 根 `package.json`：只增加必要的 devDependencies 和生成/检查脚本。
- 根 lockfile：与 package.json 同步。
- 如需更新 `tsconfig`，必须证明是类型推导必需，且不改变项目全局模块语义。

依赖约束：
- Ajv 8 + Draft 2020-12 实例（Ajv2020）。
- `ajv-formats` 用于标准 format 校验。
- `json-schema-to-ts` 用于 `FromSchema` 类型推导。
- 以上均为 devDependencies，不得新增生产运行时依赖。
- 版本采用兼容的稳定 patch，并在 lockfile 精确锁定；不使用浮动版本范围。

类型单一事实源：
1. JSON Schema 是唯一手写结构定义。
2. `generate-contract-types.ts` 从 Schema 生成只读的 `schema-literals.generated.ts`：包含 Schema 常量和 `FromSchema` 推导类型，生成文件必须有 generated 标记。
3. `types/index.ts` 只从生成文件重新导出包的公共类型；不再手写第二套 `FromSchema` 定义。
4. 增加 `--check` 模式；CI/测试必须检测生成文件与 Schema 是否漂移。
5. 禁止手写第二份 ProjectManifest / CapabilityContract / Snapshot / Evidence interface。
6. 不允许生成器改写 Schema。

Ajv 测试实例：
- 使用 Ajv2020。
- `strict: true`、`allErrors: true`、`allowUnionTypes: true`、启用 format 校验；`allowUnionTypes` 仅接受 Draft 2020-12 标准联合类型写法，不关闭其他严格规则。
- 注册 `ajv-formats`。
- 先注册本步骤所有 Schema，再编译根 Schema。
- 只允许本地已注册的 $ref；禁止运行时远程抓取 Schema。
- 测试必须验证 Schema 自身符合 Draft 2020-12 meta-schema。

## 4. JSON Schema 结构规则

所有根 Schema 必须：
- 使用 `$schema: https://json-schema.org/draft/2020-12/schema`。
- 使用稳定且唯一的 `$id`，采用 `urn:kaiwu:schema:<domain>:<version>` 形式。
- 使用对应的 `schema` const 值，如 `kaiwu.project/1`、`kaiwu.workspace/1`、`kaiwu.capability-contract/1`。
- 根对象和嵌套对象默认 `additionalProperties: false`；metadata 只能通过反向域名 namespace 扩展。
- 所有数组明确 minItems/maxItems/uniqueItems（适用时）。
- 所有必填字段写入 required；不允许依赖客户端默认值补字段。
- absent、null、空字符串、空数组语义按设计文档区分，不得混用。
- 所有联合类型使用明确 discriminator/const + oneOf，不依赖字段猜测。
- 所有 $ref 必须能在本地 Schema registry 中解析。
- 不允许任意 URL $ref、远程 schema 下载、未声明扩展字段。
- ID、commit SHA、digest、日期时间、相对路径等使用设计文档指定的 pattern/format。
- Schema 只负责结构验证；不能表达的跨数组唯一性、依赖图循环、路径 realpath/symlink、状态迁移合法性、契约版本兼容等语义，留给后续 S03/S04 validator，不要伪装成 Schema 已覆盖。

## 5. fixtures 与测试矩阵

### 5.1 正向 fixtures

必须证明：
- 最小独立 Project 可描述。
- 多语言 Project 可通过 SourcePolicy 表达 TypeScript + Go 等不同语言位置映射。
- Workspace 能表达同仓 monorepo 的本地 Project/Package 成员。
- Workspace 能表达外部仓库成员，并固定 commit。
- Project 可引用 Profile、Technology Target、Project Contract、Capability Contract、Asset、Provenance。
- Capability Contract 可表达无状态纯能力。
- Capability Contract 可表达有状态能力及合法状态模型结构。
- Capability Contract 可表达网络/存储/身份等 Effect 和 Port。
- Conformance Suite 能表达 operationRef、given/when/then、context、预期输出/错误/状态/事件/effectsObserved 和精确比较规则。
- Project Context Snapshot 能表达 task scope、来源、决策、建议、验收引用和 Evidence 引用。
- ExecutionTargetReference 能绑定 S09 Target + S13 environment digest。
- EvidenceReference/ConformanceResult 能绑定精确 commit、版本、ExecutionTarget 和 artifactDigest。

### 5.2 反向 fixtures

只测试 JSON Schema 能负责的结构错误：
- 缺失 required 字段。
- schema const 不匹配。
- enum 不合法。
- 未知字段。
- ID pattern 不合法。
- 时间/URI/format 不合法。
- oneOf discriminator 冲突。
- 类型错误（string/array/object/boolean）。
- required arrays 缺失。
- artifactDigest、commitSha、targetRef 等必需字段缺失。

以下属于后续语义校验，不得在本步骤伪称已覆盖：
- Module ID 跨数组重复。
- 未知 Module/Contract/Profile/Asset 引用。
- Dependency cycle。
- Project path traversal / symlink escape 的真实路径检查。
- SourcePolicy 扩展名冲突和语言映射重叠。
- State transition guard/operation 关联是否合法。
- Operation 引用的 Error/Effect/Port 是否存在。
- Contract/Implementation/Binding/Adapter 版本符合性。
- Conformance case 是否引用真实 operation。
- Evidence 是否过期、subject 是否与当前 commit 一致。

## 6. 禁止改动范围

本任务严禁：
- 修改 `platform/public/test-suites/project-gate/**` 的实现或旧 Schema。
- 修改 `platform/tools/project-context.ts` 或其他旧解析器。
- 修改 `templates/**`。
- 修改产品项目消费者。
- 删除或迁移旧 Schema；旧入口统一在后续 Step 6 替换。
- 新增 legacy parser、双读/双写、deprecated alias、兼容层或迁移工具。
- 自行更改设计文档中的字段、owner、ID、状态机、版本语义。
- 引入完整 Asset Manifest（S10）、Implementation Descriptor（S05）、Binding Descriptor（S06）、Adapter Descriptor（S06/S08）的正式 Schema。
- 实现 Project Graph、路径扫描、CLI、Conformance Runner、Evidence Store 或 Studio UI。
- 将测试 fixtures 当作生产项目模板。
- 因基线测试失败而顺手修复无关旧代码。

遇到设计文档与现有代码冲突时，以设计文档为准；遇到设计文档内部冲突时立即停止该字段施工，提交冲突位置、fixture、影响范围和最小修订建议，等待 ChatGPT 裁决。

## 7. 实施顺序

1. 读取根 `AGENTS.md`、本任务书、S03/S04 详细设计、总体蓝图、索引和当前 package scripts。
2. 确认当前分支是 `implementation/phase1-s03-s04-step1-schemas-2026-12-26`，基线 main 为 `ad7f1c7ea32aa12329cc8d44138d401d0de9c7a0`。
3. 先运行基线检查并记录每条命令的退出码，不修复无关问题。
4. 建立公共 Schema registry / Ajv test utility，并先注册 Shared Diagnostic / SourceReference。
5. 按 owner 顺序完成 S03 Project Model Schema。
6. 完成 S04 Capability Contract + Conformance Suite Schema。
7. 完成 S12 Snapshot Schema。
8. 完成 S13 ExecutionTarget/Evidence/ConformanceResult Schema。
9. 完成类型派生器和所有 types/index.ts。
10. 完成正反向 fixtures 与 Schema tests。
11. 更新 package.json/lockfile 和必要脚本。
12. 运行全部验收命令，检查 generated type drift。
13. 做一次独立自审：字段是否与设计文档逐项一致、owner 是否混淆、$ref 是否闭合、是否误把语义校验塞进 Schema。
14. 提交一个清晰的 Step 1 commit，并创建 Draft PR；不得自行合并。

Schema 文件由主执行 AI 单一写入；子代理只能做独立只读审计或测试用例建议，不得并行修改同一 Schema/公共类型入口。

## 8. 验收命令与门槛

至少运行并记录：
- `npm run check:fast`
- `npm run typecheck`
- `npm test`
- `npm run check:docs`
- `npm run contracts:check`（generated Schema/Type drift 检查）

必须全部满足：
1. 所有根 Schema 通过 Draft 2020-12 meta-schema 验证。
2. 所有 $ref 本地解析成功；无远程 $ref。
3. 所有 valid fixtures 通过；所有 invalid fixtures 因预期结构错误失败。
4. TypeScript 类型从 JSON Schema 派生；没有手写重复 interface。
5. 生成文件 drift 检查通过。
6. Ajv 配置统一，无不同目录各自创建不同 strict/format 规则。
7. Project/Workspace/SourcePolicy/Context Snapshot/Capability Contract/Conformance/Evidence 字段与权威设计逐项一致。
8. 没有修改旧消费者、模板、Project Gate 或旧 Schema。
9. 没有新增生产运行时依赖。
10. 没有新增旧格式兼容路径。
11. 所有实际运行的测试绑定最终 commit SHA；未运行项明确标记，不得声称通过。

## 9. 完成后必须提交的报告

执行 AI 回复必须包含：
- 最终 commit SHA 和 PR URL。
- 实际新增/修改文件清单。
- 每个 Schema 的 schema ID / $id / owner / consumer。
- JSON Schema 与 TypeScript 类型派生方式。
- 所有测试命令、退出码、结果。
- 正向/反向 fixture 数量。
- CI 状态和链接。
- 明确列出未完成项、未运行项和已知风险。
- 明确确认没有改旧消费者、模板、Project Gate、旧 Schema 或加入兼容层。
- 如有任何偏离本任务书的内容，逐条说明原因，不得隐藏。

**本 Step 完成后停止。** 不进入 Project Model parser、Capability Contract semantic validator、Project Gate、模板、消费者迁移或下一轮 S05/S06 施工。等待 ChatGPT 独立验收后再下达 Step 2。


## 10. 本轮实际实施记录（2026-12-26）

### 10.1 已实现范围

- Shared：Diagnostic / SourceReference Draft 2020-12 根 Schema、共享类型入口、2 个正向 fixtures、2 个反向 fixtures。
- S03：Project / Workspace Draft 2020-12 根 Schema、共享定义、4 个正向 fixtures、5 个反向 fixtures。
- S04：Capability Contract / Conformance Suite 根 Schema、共享定义、4 个正向 fixtures、6 个反向 fixtures（含 output/error 互斥反例）。
- S12：Project Context Snapshot 最小 Schema，sourceRefs 复用 Shared SourceReference；1 个正向 fixture、1 个静态反向 fixture；缺失 taskScope 的反例由测试从正向 fixture 派生，避免在仓库中放入被密钥扫描规则误判的 UUID 常量。
- S13：ExecutionTargetReference / EvidenceReference / ConformanceResult 最小 Schema、5 个正向 fixtures、4 个反向 fixtures；EvidenceReference 允许 incomplete/inconclusive 记录缺少尚未获得的执行字段，passed 必须完整；ConformanceResult 不包含 incomplete 状态。
- Ajv2020 统一测试实例、Schema registry、JSON Schema → TypeScript 类型生成器、五个 owner-specific Schema 测试套件。
- 根工具链依赖和锁文件；四个契约包 manifest 的第三方开发依赖声明。
- PR Checks 安装方式改为基于提交锁文件的 `npm ci`。

### 10.2 类型单一事实源实现

- JSON Schema 是唯一手写结构事实源。
- `generate-contract-types.ts` 为 Shared、S03、S04、S12、S13 生成 schema literal 常量和 `FromSchema` 推导类型。
- 五个类型包的 `types/index.ts` 只重新导出生成类型；`contract.d.ts` 继续作为公共类型入口。
- `contracts:check` 比对全部生成文件与 Schema 真源，防止漂移。
- 跨 Schema 引用通过显式 `references` 解析；运行时 Ajv 只注册本地 Schema，不远程抓取。

### 10.3 最新已完成验证

验证提交：`9525cf68f4460c7164e36574d7b120507b5f895e`

GitHub Actions：<https://github.com/qinglixiong/kaiwu/actions/runs/51945321896>

该提交的 PR Checks 全部通过：

- `npm ci --no-audit --no-fund`：通过。
- `npm run contracts:check`：通过。
- `npm run typecheck`：通过。
- `node platform/tools/check-docs.ts`：通过。
- `node tooling/shared/validate-schemas.ts --ci`：通过；共享 Diagnostic / SourceReference 已纳入 registry 与 meta-schema 验证。
- 独立产品生成器 clean-checkout 验证：通过。
- PR 必需测试套件：183 tests passed，0 failed。
- 统一质量门：10/10 项通过；密钥扫描、能力资产目录、准入、文档、类型检查、能力包自测、工具生态、模板、资源协议契约和声明式契约均通过。

本次任务书证据更新之后仍需对最新分支头重新运行 PR Checks；该复验通过后，本 Step 即提交 ChatGPT 架构最终验收；不进入 Step 2。

### 10.4 明确未完成、不得误报

- 尚未实现 Project Model parser / semantic validator / Project Graph。
- 尚未实现 Capability Contract semantic validator / runtime conformance runner。
- 尚未迁移 Project Gate、模板或既有消费者。
- 尚未实现 Context Snapshot assembler、Execution Runner、Evidence Store。
- 未合并 PR；本 Step 结束后停止，等待 ChatGPT 独立架构验收和 Step 2 指令。


### 10.5 ChatGPT 独立架构验收结论

验收基线：`e0a213e05a3cd7892f3a3d122757796916c1ce24`；PR Checks：`51945408635` 与 `51945416116`，均完整成功。

**验收结论：通过（Step 1 范围内）。**

验收依据：
- S03 Project/Workspace、S04 Capability/Conformance 的 owner 边界明确；Shared 只承载 Diagnostic / SourceReference 公共结构。
- S12 Snapshot 复用 Shared SourceReference；S13 拥有执行目标、EvidenceReference 和持久化 ConformanceResult；S04 只拥有符合性语义与判定规则。
- Draft 2020-12 Schema 引用闭合；严格 Ajv 校验、正反向 fixtures、跨 Schema 引用和 FromSchema 类型推导均由 CI 验证。
- Conformance Case 的 output/errorCode 互斥；EvidenceReference 的 passed 完整性与 incomplete/inconclusive 语义正确区分。
- JSON Schema 是唯一手写结构事实源；生成文件有漂移门禁；公共类型入口不保留第二套手写定义。
- 未改动旧 Project Gate、旧解析器、模板或既有消费者；未引入历史兼容和迁移桥接。

**明确不属于本轮验收范围（不是遗漏）：**
- Project Model parser、semantic validator、Project Graph。
- Capability Contract semantic validator、运行时 Conformance Runner。
- Project Context Snapshot assembler。
- Execution Runner、Evidence Store。
- Project Gate / 模板 / 既有消费者迁移。

**后续控制：**
- Step 1 关闭。
- PR #35 继续保持 Draft 且不合并；是否转为 Ready、合并或继续施工由用户明确决定。
- 不自动启动 Step 2；等待用户下一条指令。


### 10.6 ChatGPT 独立复核补强（2026-12-26）

复核发现 Shared Diagnostic 的 `code` 原先仅约束非空字符串，未落实设计要求的稳定机器可识别代码格式。已收紧为 `^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$`，并增加 `diagnostic-invalid-code.json` 反向 fixture 与测试断言。生成类型同步更新。

本补强不改变字段、Owner 或契约版本，只收紧结构约束。最新分支头 `64aaacc130d648f4a828da2e9da91529bef0278f` 的两条 PR Checks 均完整通过；必需测试 183/183，统一 L1 质量门 10/10。Step 1 最终验收通过。


### 10.7 Step 1 最终验收（2026-12-26）

**ACCEPTED**

- 最终验收 SHA：`64aaacc130d648f4a828da2e9da91529bef0278f`
- PR #35：仍为 Draft / Open，未合并。
- 最新分支头两条 PR Checks：`51945657191`、`51945670301`，均 completed / success。
- 必需测试套件：183 passed / 0 failed。
- 统一 L1 质量门：10/10。
- Schema/Type drift、严格类型、文档、Draft 2020-12 Schema、独立产品生成器 clean-checkout 均通过。
- Diagnostic.code 格式补强已纳入最终验收。

**验收边界：** 仅验收 Shared / S03 / S04 / S12 / S13 的本轮 Schema、类型派生和结构测试。不得把本结果描述为 S03/S04 运行时能力或整个 Phase 1 完成。Parser、Semantic Validator、Project Graph、Location Resolver、Contract Reference Resolver、Conformance Runner 和真实消费者均未完成。
