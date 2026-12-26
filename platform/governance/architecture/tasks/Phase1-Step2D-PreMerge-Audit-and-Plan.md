# S03 Step 2D 合并前事实审计与施工规划

> **阅读须知：历史事实与本文件口径（终态补记）**
>
> - 原始审计基线 SHA：`4a1fde3`（PR #43 早期 head）。下方第 1 章起的事实明细、结论摘要、裁决与操作记录，描述的都是**该基线时**的事实，**不代表当前状态**，也不能当作对当前代码的断言。
> - 当前终态摘要：D-01 嵌套项目目录隔离、D-02 成员级诊断归属、D-03 统一预算、D-05 显式成员声明、D-06 叠层 PR 门禁**均已实施**；D-04 内容寻址缓存键按架构裁决**暂缓**（无消费者，未新增 cache-key 实现与任何缓存）。
> - 预算共享是**上层调用方的显式协调行为**：一次逻辑解析由调用方用 `createBudgetUsage()` 创建一个 `BudgetUsage`，并把这个同一引用显式传给参与该次解析的每个 Resolver 调用。两个 Resolver 之间不存在自动嵌套、自动传递或自动共享；不传 `usage` 时各自独立计数。契约原文见 `platform/public/contracts/project-model/README.md` 的 "Resolution contracts"。
> - 失败语义分两层，不可混写：`consumeBudget` 的**单次扣减**具原子性——额度不足则拒绝且计数不推进；但**已成功的扣减即使后续 I/O 失败也不保证回滚**，同一 `usage` 上的重试从剩余额度继续，而不是重新领取满额。
> - 上层 Location 编排（2D 解析后逐 Project 调用 2C）留给 S12/S13 的**实际消费者**设计，本阶段不新增编排函数、不新增公共 API。
> - 下方原始审计与实施记录按要求保留原样，仅用于历史追溯；凡与当前代码冲突之处，以 `platform/public/contracts/project-model/src/` 与该包 `README.md` 为准。

- 审计对象：`implementation/phase1-step2d-workspace-resolver-2026-12-26` @ `4a1fde3`（PR #43）
- 审计方法：一次性工作区检查签出代码、读取 Schema 与实现、运行既有测试、通过 GitHub API 核对 PR 基线与 CI；不依据历史文档推断当前状态。
- 本地基线环境：macOS，Node `22.23.2`，工作卷 APFS（经验证为大小写不敏感）。
- 结论状态：审计与规划完成；**未修改任何实现文件**，等待架构裁决后按 D-05 → D-06 顺序施工。

## 1. 结论摘要

| 项 | 现状 | 结论 |
|---|---|---|
| D-01 嵌套项目目录可见性 | 2C 目录遍历无任何排除能力；2D 从不调用 2C | **缺失**，需新增契约与实现 |
| D-02 Member 级诊断归属 | 指针已带成员位置，`subjectRef` 恒为 projectId | **部分具备**，归属语义需补齐 |
| D-03 统一预算对象 | 2C 四字段、2D 四字段，两套独立类型与校验 | **缺失**，需统一为超集预算 |
| D-04 内容寻址缓存键 | 全仓库无缓存与哈希实现 | **缺失**，属新建（不是修 bug） |
| D-05 显式成员声明 | Schema `members` 为必填数组，路径正则仅做校验，无目录发现 | **已满足**，补回归测试即可 |
| D-06 叠层 PR 顺序 | 真实链路比任务描述多两层：`#35 → #36 → #38 → #40 → #43` | **需订正**任务表述 |

## 2. 事实明细

### D-01 嵌套项目目录隔离

- 2C 唯一入口 `resolveProjectLocations(root, manifest, budget)`（`platform/public/contracts/project-model/src/locations.ts:66`），内部逐 Location 调 `walkProjectLocation`（`src/locations.ts:159`）。
- 目录遍历 `location-walk.ts` 只做越界与符号链接检查（`isPathWithin(projectRoot, real)`，`src/location-walk.ts:236`），**没有任何代表"边界"的输入**，因此父项目 Location 若为 `.` 或包含子项目目录，会把子项目文件计入父项目。
- 2D 的 `resolveWorkspace`（`src/workspace-resolver.ts:278`）完成成员路径解析、项目声明装载、Workspace 图构建，**全程未调用 2C**（全仓库 `resolveProjectLocations` 只出现在 `tests/locations.test.ts`）。
- 结论：隔离能力当前既无契约也无实现；2D 只解决"项目根在哪"，资产归属仍悬空。

### D-02 Member 级诊断归属

- 共享诊断 Schema 为 `code / severity / message / pointer / subjectRef / remediation`，且 `additionalProperties: false`（`platform/public/contracts/shared/types/schema-literals.generated.ts:5-30`）。
- 2D 中 `addDiagnostic` 统一把 `subjectRef` 置为 `group.projectId`（`src/workspace-resolver.ts:88`、`:404`、`:437`、`:475`、`:497`），成员身份只能从 `pointer`（`/members/<index>/…`）反推。
- 同一 Project 被多个 Member 引用时，`analyzeWorkspaceManifest` 按 projectId 归组（`src/workspace-resolver.ts:369` 起使用 `analyzedWorkspace.value.projects`），声明只装载一次——这条已成立。
- 结论：防重复装载已具备；"问题来自哪条成员引用"尚无稳定字段，需约定或扩 Schema。

### D-03 预算

- 2C：`LocationResolutionBudget { maxFiles, maxEntries, maxDepth, maxBytes }`（`src/location-walk.ts:16-19`），校验在 `src/locations.ts:47-51`，消耗计数在 `src/location-walk.ts:90`、`:301`、`:325`、`:329`。
- 2D：`WorkspaceResolutionBudget { maxMembers, maxProjects, maxPathEntries, maxTotalManifestBytes }`（`src/workspace-resolver.ts:22-27`），校验在 `:81-86`，读取预算状态 `ReadBudget { bytes, pathEntries }`（`:58`）跨文件累计。
- 两者无共享类型、无共享计数器；2D 也未把额度传递给任何 2C 调用（因未调用）。
- 结论：必须引入上层统一预算，并保证子过程不能重复领取完整额度。

### D-04 缓存

- `grep -rni "cache|hash"` 在 `project-model/src` 无任何命中。
- 结论：不存在"当前缓存"，D-04 是**新增确定性缓存键函数**，不含缓存存储；任务书要求的"检查缓存是否遗漏间接参与图构建的项目声明"改为：缓存键必须覆盖全部 `analyzeWorkspaceManifest` 归组后的 Project 声明（含仅被成员间接引用的项目）。

### D-05 显式成员声明

- `schemas/workspace.schema.json`：`members` 必填、`minItems: 1`；成员项 `required: [memberId, ref, path]`，`additionalProperties: false`。
- 成员 `path` 正则仅约束"禁止绝对路径、反斜杠、`..` 段、非法字符"（`workspace.schema.json` → `$defs.member.properties.path.pattern`），属**校验**用途。
- 目录枚举仅出现在两处：`workspace-path.ts:33`（逐段校验大小写真实性）与 `locations.ts`/`location-walk.ts`（Location 内文件遍历），均非成员发现。
- 结论：合规。需补一条"目录里存在 `kaiwu.project.json` 但未声明时不得成为成员"的回归测试，锁定该原则。

### D-06 叠层关系（实测，非推断）

| PR | head 分支 | base 分支（实测） | CI |
|---|---|---|---|
| #35 | `implementation/phase1-s03-s04-step1-schemas-2026-12-26` | main | 待核 |
| #36 | `implementation/phase1-step2a-project-manifest-loader-2026-12-26` | #35 分支 | success（`456f7bc8`） |
| #38 | `implementation/phase1-step2b-project-semantic-graph-2026-12-26` | #36 分支 | 待复测 |
| #40 | `implementation/phase1-step2c-location-resolver-2026-12-26` | #38 分支 | success（`8cc3fc8e`） |
| #43 | `implementation/phase1-step2d-workspace-resolver-2026-12-26` | #40 分支 | success（`4a1fde3`） |

- 任务书写的 `#38 → #40 → #43` 不完整：真实链条下端还有 #36（2A）与 #35（Schema），合并必须自 #35 起逐层向上。
- 另有验证型 PR #37/#39/#41/#42/#44，均为一次性 CI 验证载体，不应作为合并入口，用完即关。

### 既有测试基线（本地实跑）

- 命令：`node --test "platform/public/contracts/project-model/tests/*.test.ts"`
- 结果：**79 用例 / 78 通过 / 1 失败**。
- 失败项：`resolver rejects case-colliding directory entries and mismatched manifest path casing`（`tests/locations.test.ts:242`）。
- 原因：本机工作卷大小写不敏感，`src/Foo.ts` 与 `src/foo.ts` 无法并存（`readdir` 仅见 `Foo.ts`），碰撞场景在该卷上不成立。属**环境前置条件缺失**，不是实现缺陷；Linux CI 上通过。
- 含义：任务书所称"240/240"是全量必需测试的数字，与项目模型目录 79 例不是同一口径，需在验收时分别记录。

## 3. 目标补充决议（待批准）

### D-01 嵌套隔离

- 隔离边界来源：Workspace 中**已显式声明**的 Project 根（经 `realpath` 归一后的绝对真实路径集合），由调用方（2D 或上层编排）计算并传入。
- 2C 增加**可选第 4 参数** `exclusions`（只读真实路径集合）；遍历时不进入任何命中排除集的目录；父项目仍可持有指向子项目的显式模块依赖，隔离只作用于"资产归属"。
- 命中排除目录不报错、不告警，不产生诊断噪声；若某 Location 自身路径即为被排除根，报 `LOCATION_EXCLUDED_ROOT`。
- 兼容性：缺省不传 = 现有行为，2C 现有调用与测试不受影响。

### D-02 诊断归属

- 不新增诊断类型、不改共享 Schema。约定：成员级问题 `pointer` 以 `/members/<index>` 开头且 `subjectRef` 填 `memberId`；项目级问题 `subjectRef` 填 `projectId`，`pointer` 指向项目声明内字段。
- 同一 Project 多成员时，成员级诊断按成员逐条产出且顺序确定（先 memberIndex 升序，再 code）。
- 说明：任务书示例中的 `WorkspaceDiagnostic` 不落地为独立类型，避免与共享 `Diagnostic` 重复。

### D-03 统一预算

- 新增 `ResolutionBudget`（超集）：`maxFiles, maxEntries, maxDepth, maxBytes, maxMembers, maxProjects, maxPathEntries, maxManifestBytes`，配 `BudgetUsage` 计数器（一次性创建、向下传递引用）。
- 2C 继续接受窄类型（结构兼容，无需改签名）；2D 接受超集；上层只创建一次预算与计数器，子过程共享同一计数器，从而无法重复领取额度。
- 不为"兼容旧调用"复制第二套限制逻辑。

### D-04 缓存键

```
cacheKey = sha256(
  "kaiwu.workspace.graph/1\n" +
  canonicalWorkspaceManifestHash + "\n" +
  join("\n", sorted [ projectId + ":" + canonicalProjectManifestHash ])
)
```
- 规范化：对象键升序、数组按稳定键排序（members 按 memberId，locations 按 locationId，dependencies 按模块标识），UTF-8、无 BOM、LF 换行、去尾随空白。
- 覆盖范围：全部归组后的 Project（含仅被成员间接引用者）；不引入 mtime/时间戳。
- 纯函数，不做缓存存储；存储留给上层（S12/S13）。

### D-05 显式声明

- 保持现状；新增回归测试锁定"未声明目录不得成为成员"。

### D-06 叠层门禁

- 合并顺序固定 `#35 → #36 → #38 → #40 → #43`，逐层独立 CI；上层 CI 不得替代下层验收。
- 每层合并后，上一层分支需 rebase 到新 main 并重跑 CI，结果与新 head SHA 绑定。
- 验证型 PR（#37/#39/#41/#42/#44）在使用完毕后关闭，不进入合并队列。

## 4. 文件级施工规划

| 文件 | 动作 | 对应 |
|---|---|---|
| `src/budget.ts` | 新增：`ResolutionBudget`、`BudgetUsage`、`createBudgetUsage`、校验函数 | D-03 |
| `src/location-walk.ts` | 改：`walkProjectLocation` 接受共享计数器与 `exclusions`；进入目录前 realpath 判定跳过 | D-01、D-03 |
| `src/locations.ts` | 改：新增可选 `exclusions` 参数；预算改用共享类型/计数器；`LOCATION_EXCLUDED_ROOT` 诊断 | D-01、D-03 |
| `src/workspace-resolver.ts` | 改：改用超集预算；导出成员根集合；成员级诊断归属 helper | D-02、D-03 |
| `src/workspace-cache-key.ts` | 新增：规范化与哈希 | D-04 |
| `src/index.ts` | 改：导出新增公共符号 | D-01、D-03、D-04 |
| `tests/locations-nested.test.ts` | 新增：父子、多层、重叠、符号链接入子项目、缺失子根、越界 | D-01 |
| `tests/budget.test.ts` | 新增：共享计数器不被重复领取、超限稳定失败、窄调用兼容 | D-03 |
| `tests/workspace-diagnostics.test.ts` | 新增：成员级/项目级归属、多成员同项目、顺序确定性 | D-02 |
| `tests/workspace-cache-key.test.ts` | 新增：清单变更、单项目变更、间接项目变更、mtime-only 变化、顺序不同规范化相同、多成员同项目 | D-04 |
| `tests/workspace-manifest.test.ts` | 改：追加"未声明目录不入伍" | D-05 |
| `README.md`（contracts/project-model） | 改：预算、隔离、诊断归属、缓存键四处契约 | D-01..D-04 |
| 本文件 | 改：实施记录与验收结果追加 | D-06 |

不触碰：2B 图语义（`analyze.ts`/`graph.ts`/`semantic.ts`）、`workspace-manifest.ts` 成员语义与 Schema 字段、2C Glob 编译器的语法集合、`pr-checks.yml` 测试清单（已含 project-model 测试）。

## 5. 风险与回滚

| 风险 | 处置 |
|---|---|
| 2C 增参数导致外部调用破坏 | 参数可选、缺省行为不变；现有 17 例 locations 测试必须全绿 |
| 排除集合语义被误用为"多项目扫描" | 决策记录注明：exclusions 只做隔离，不产生成员、不推断身份 |
| 共享计数器改变 2C 预算测试预期 | 保留 2C 原有四字段语义与错误码，仅更换承载类型 |
| 缓存键规范化不稳定 | 用固定夹具与"顺序打乱输入"测试锁定 |
| 叠层顺序误合并 | 文档写死顺序 + 每层独立验收记录 |

回滚：全部改动集中在 `project-model` 契约目录内，单提交可回退；2C 行为可通过不传 `exclusions`、不共享计数器回到现状。

## 6. 架构裁决（ChatGPT 首席架构师）

### D-01 嵌套 Project 资产隔离：批准
- 2C `resolveProjectLocations` 增加可选第四参数 `options.excludedProjectRoots`；不传时保持原行为。
- 输入必须是绝对路径且指向现存目录，由 2C 使用 realpath 规范化。
- 仅排除当前 Project root 内部的其他 Project root（严格后代）；父 Project 不得因自身嵌套于另一个 Project 而被排除。
- 普通目录、嵌套目录及符号链接目标命中排除根或其后代时整棵子树跳过，不产生诊断。
- Location 自身根落入排除 Project 根时返回 error `LOCATION_EXCLUDED_ROOT`。
- 排除只定义资产归属，不创建 Workspace member、不推断依赖、不改变 Module dependency。
 
### D-02 诊断归属：批准，不扩展 Shared Diagnostic Schema
- 成员级问题：`pointer` 精确指向 `/members/<index>/...`，`subjectRef` 使用对应 `memberId`。
- Project 级问题：`pointer` 指向 Project Manifest 字段或 Workspace 中该 Project 的共享声明位置，`subjectRef` 使用 `projectId`。
- Workspace root/Manifest 整体问题不伪造 memberId。
- 同一 Project 多 Package members 时，成员级问题逐成员报告并按 memberIndex 排序；Project Manifest 结构/语义问题只报告一次。
- 继续复用 Shared `Diagnostic`，不新增 `WorkspaceDiagnostic`。

### D-03 统一预算：批准，采用共享 usage 上下文
- 新增 `ResolutionBudget` 上限：`maxFiles`、`maxEntries`、`maxDepth`、`maxBytes`、`maxMembers`、`maxProjects`、`maxPathEntries`、`maxManifestBytes`。
- 新增 `BudgetUsage` 计数：`files`、`entries`、`bytes`、`members`、`projects`、`pathEntries`、`manifestBytes`；深度按当前递归路径与 maxDepth 比较。
- 上层只创建一次 usage 并向下传递同一引用；组合调用不得复制计数器或重新领取完整额度。
- 独立 2C/2D 调用仍可使用窄预算并在内部创建 usage；组合调用可注入共享 usage。
- `maxBytes` 只计 Location 纳入的普通文件；Manifest 字节由 `maxManifestBytes` 单独约束。
- 所有计数在消耗前检查上限；超限失败且不返回部分结果。

### D-04 Workspace Graph 缓存键：本轮暂缓
- 当前没有缓存消费者或缓存存储。现在冻结 canonical serialization 会提前决定数组排序规则，可能错误改变有语义顺序数组的哈希。
- 本轮不新增 cache-key 文件、哈希依赖或缓存 API。待 S12/S13 出现真实消费者及失效模型后再定义。

### D-05 显式成员声明：维持
- 只认 `kaiwu.workspace.json` 显式声明的 members；目录中存在 `kaiwu.project.json` 不会自动成为成员。
- 增加回归测试锁定，不做目录发现。

### D-06 文件系统大小写测试
- 保留严格断言；仅在实测不支持同目录大小写区分的文件系统上显式 skip 并记录原因。
- Linux CI 必须执行该用例，不得平台通用 skip。

## 7. 本阶段执行记录

### D-02 诊断归属实施

- Workspace Manifest analyzer 的成员级错误已统一填充对应 `memberId` 到 `subjectRef`，pointer 精确定位到 `/members/<index>/...`。
- 重复完整 Project member、混合 Project/Package member、重复 Package member、路径不一致、repository pin 冲突和重复 Project path 均定位到具体成员。
- Workspace Resolver 对共享 Project root 的路径/Manifest 读取错误按成员逐条报告；Package 缺失、Project identity mismatch 和 member repository pin 校验也指向准确 member。
- Project Manifest 自身的结构/语义错误及 Workspace reverse-reference 错误仍以 `projectId` 为 subjectRef；不修改 Shared Diagnostic Schema。
- 新增断言覆盖 pointer、subjectRef 和多 Package member 的诊断顺序；当前验证通过 275 项测试、L1 10/10。

### D-01 嵌套 Project 隔离实施

- 已新增 `ProjectLocationResolutionOptions.excludedProjectRoots` 可选参数，保持原三参数调用行为不变。
- Exclusion 路径必须为绝对路径且指向现存目录；Resolver 使用 realpath 规范化，并只采用当前 Project root 内部的严格后代 Project roots。
- Location 根本身落入 exclusion 时返回 `LOCATION_EXCLUDED_ROOT`；遍历时普通目录、嵌套层级及符号链接别名命中 exclusion 后整棵子树跳过，不产生噪声诊断。
- 新增测试覆盖嵌套子 Project、多层目录、symlink alias、Location root 落入 exclusion、相对路径拒绝和自排除拒绝。
- 待验证：最新 PR head 的 TypeScript、项目模型测试和 L1 质量门；验证通过前不标记 D-01 完成。

### D-02 成员级诊断归属实施

- 现状（并行会话已在远端落地）：`addMemberDiagnostics(diagnostics, memberEntries, code, severity, message, suffix)` 已对成员路径失败、root 别名、声明缺失/读取失败、`ref.projectId` 不一致逐成员产出 `pointer=/members/<index>/...`、`subjectRef=memberId`；Package 与 repository pin 亦按成员归属。
- 本轮补齐：上述三处调用此前缺少 `severity` 实参（把 message 传进 severity 位），已修正为 `'error'`，并保留 `subjectRef=memberId` 语义；未新增诊断类型、未改 Shared `Diagnostic` Schema、未保留并行实现。
- 保持项目级：`workspaceRef` 不一致、Project Manifest 结构/语义问题、Workspace root/Manifest 整体问题仍只报告一次并使用 `projectId` 或不伪造身份。
- 测试：`tests/workspace-diagnostics.test.ts` 6 例（缺失声明逐成员、projectId 不一致归到成员引用、只指向坏成员、未知 packageId 归到具体成员、多包成员只装载一次、重复解析顺序确定）。

### D-03 统一预算实施

- `src/budget.ts`：`ResolutionBudget`（八项上限：maxFiles/maxEntries/maxDepth/maxBytes/maxMembers/maxProjects/maxPathEntries/maxManifestBytes）、`LocationResolutionBudget = Pick<ResolutionBudget, 四个 Location 上限>`、`WorkspaceResolutionBudget = Pick<ResolutionBudget, 四个 Workspace 上限>`、`BudgetUsage`（files/entries/bytes/members/projects/pathEntries/manifestBytes）、`createBudgetUsage`、`isBudgetUsageValid`、`canConsumeBudget`、`consumeBudget`、`isResolutionBudgetValid`。
- 2C：`ProjectLocationResolutionOptions.usage` 可选注入；未注入时内部新建 usage，窄四字段预算与三参数调用行为不变。深度仍按当前递归路径与 `maxDepth` 比较，`maxBytes` 仍只计 Location 纳入的普通文件。
- 2D：删除本地 `ReadBudget`，统一改用 `BudgetUsage`（`manifestBytes` 计声明字节、`pathEntries` 计路径项）；`resolveWorkspace(root, budget, options?)` 支持注入共享 usage；`usage.members` / `usage.projects` 改为**消耗前累计并比较**，因此重复、嵌套或组合调用都不能重新领取完整额度。
- 字段命名已收敛：后续提交把 2D 既有 `maxTotalManifestBytes` 统一改名为 `maxManifestBytes`，窄类型改为 `Pick` 派生，因此不再需要任何投影/适配函数。
- 测试：`tests/budget.test.ts` 15 例（计数器初值与用量校验、消耗原子性、八字段校验含 `maxDepth` 0、2C 窄预算兼容、2C 接受超集、共享 usage 超限、不共享则各自满额、声明字节与成员数跨运行累计后失败、2C+2D 共用同一 usage 的联合计量、逐文件失败不推进计数、单目录项计一次、失败重跑后计数不越界、两个 Resolver 各自对 usage 做快照）。

### D-04 Workspace Graph 缓存键：按裁决暂缓

- 本机实施阶段曾起草 `src/workspace-cache-key.ts` 与 9 例测试；收到裁决后**未纳入本分支**：不新增 cache-key 文件、不引入哈希 API、不留半成品。
- 现有实现中亦无缓存存储或失效逻辑可改，因此本轮不存在"缓存错误命中"风险面。
- 待 S12/S13 出现真实消费者与失效模型后，再按裁决定义 canonical serialization 与数组排序语义。

### D-05 显式成员声明实施

- 代码无需改动（Schema 已禁止目录推断）；新增两条回归测试：未声明的 `apps/ghost` 目录不得成为成员（并断言 `projectRootExclusions` 只含已声明 Project）、Glob 形式成员路径被 Schema 拒绝（实测 `INVALID_WORKSPACE_SCHEMA`）。

### D-06 验收与合并门禁

- 大小写冲突用例按裁决保留严格断言，仅在同一目录无法区分大小写的文件系统上显式 skip 并写明原因（运行时探测，不做平台判断），Linux CI 必跑。
- 当前上游 `#35/#36/#38/#40` 已按依赖顺序合并进入 `main`；本 PR #43 已重建为直接基于 `main` 的独立增量。
- 验证型 PR #37/#39/#41/#42/#44 均已关闭，不进入正式合并队列。
- 本次分支整理后，必须以当前 PR head SHA 的 CI 和最终架构审查作为 #43 合并门禁；历史分支 CI 不得替代。

## 8. 本轮验收结果（本地实跑）

| 检查 | 命令 | 结果 |
|---|---|---|
| 项目模型全量测试 | `node --test "platform/public/contracts/project-model/tests/*.test.ts"` | **112 用例 / 111 通过 / 1 跳过 / 0 失败** |
| 类型检查 | `npm run typecheck` | 通过（第一方 TS + standalone 前后端 strict） |
| 2C 测试 | `tests/locations.test.ts` | 21 例：20 通过 + 1 跳过（卷不敏感守卫），含既有嵌套排他与快照用例 |
| 新增测试 | `locations-nested` 3 / `workspace-diagnostics` 6 / `budget` 8 / `workspace-resolver` 追加 2 | 全部通过 |
| Schema 校验 | `node tooling/shared/validate-schemas.ts --ci` | 通过 |
| 文档链接 | `node platform/tools/check-docs.ts` | 通过（88 份文档 / 120 条相对链接） |
| 类型漂移 | `npm run contracts:check` | 通过 |
| 统一质量门 | `node platform/tools/check-all.ts` | 10/10（L1） |

- 相对于本轮起点（远端 `ff3aac6`：2C 排他 + 2D 两阶段根解析 + 成员级诊断 + 路径身份索引简化）新增 20 例，项目模型用例总数 112。
- 本机跳过的用例依赖大小写敏感卷，由 Linux CI 覆盖；断言未放宽、用例未删除。

## 9. 兼容性与剩余风险

| 项 | 结论 |
|---|---|
| 2B 图分析语义 | 未触碰 `analyze.ts` / `graph.ts` |
| 2C 公共契约 | 仅新增可选 `usage` 选项；`excludedProjectRoots` 行为与裁决一致，未改动 |
| 2D 公共契约 | `resolveWorkspace` 仅新增可选第三参数；诊断码未改，仅成员级归属更精确 |
| 共享诊断 Schema | 未修改 |
| 预算语义 | 2C 四字段、2D 四字段含义均未改；新增共享计数器与累计比较 |
| 缓存 | 按裁决未实现，无新增公共 API |

剩余风险（需架构确认）：

1. `usage.members/projects` 累计后，调用方若复用同一 usage 做多次"独立"解析会提前触顶。约定应为：一次逻辑解析共享 usage，独立解析新建 usage；该约定需在 S12/S13 编排层落文。
2. `projectRootExclusions` 只输出边界，不负责调用 2C；"2D 解析后逐项目解析 Location"的编排仍由上层承担，本轮未新增编排函数。
3. ~~统一预算字段名与 2D 既有字段名不一致~~：已通过一次改名统一为 `maxManifestBytes` 并改为 `Pick` 派生，该项已消除。
