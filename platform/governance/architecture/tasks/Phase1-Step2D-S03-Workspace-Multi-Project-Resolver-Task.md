# Phase 1 / Step 2D — S03 Workspace Multi-Project Resolver

> 状态：DESIGN FROZEN — implementation pending
> 架构 Owner：ChatGPT（Kaiwu 首席架构师）
> 基线：Step 2C head `8cc3fc8e19dbea14bbcdcbecf2aab785ac186d80`
> 上游：Step 2C PR #40（Draft，未合并；其上游为 Step 2B PR #38）
> 本步骤实现 Workspace Manifest 的解析、语义校验、Project 成员定位、Project Manifest 装载、Workspace Module Graph 与跨 Project Module Dependency 解析。
> 不执行命令、不下载/clone 仓库、不读取源文件内容、不查询 Git 工作区状态、不实现 S12 Context Assembly 或 S13 Runner。

## 1. 定位与成功定义

Workspace 是多个独立 Project 的显式组合边界。Project 仍然是工程语义、Module、Package、Location、Command 和 Project Graph 的权威 Owner；Workspace 只声明成员关系、成员在 Workspace 文件系统中的位置，并派生跨 Project 的组合视图。

成功定义：
- 通过固定文件名 `kaiwu.workspace.json` 读取 Workspace Manifest；不搜索、不推断 Workspace root。
- 对每个唯一 Project identity 只装载一次 Project Manifest，并验证 Project identity、Workspace reverse reference 和 Package reference。
- 成员路径必须是规范 POSIX 相对路径；真实路径必须留在 Workspace root 内；禁止大小写路径猜测、符号链接逃逸、不同 Project 指向同一真实目录。
- Project-level 与 Engineering Package-level 两种成员都具有确定语义。
- 建立确定性 Workspace Graph，保留 Project、Module、Package member 及跨 Project dependency 的身份和来源。
- 对 Workspace 内部跨 Project Module dependency 验证目标 Project/Module；Workspace 外依赖保留为 external，不错误地要求所有依赖都必须成为 Workspace member。
- 合并后的 required compile/runtime/build Module dependency 图无环，并返回确定性的 provider-first 顺序。
- 任一 error 均不返回部分 ResolvedWorkspace；warning 可随成功结果返回。
- 结果确定性排序、深层冻结；输入 Manifest 不被修改。

## 2. 现状事实与问题

已核对 Step 2C 基线：
- `workspace.schema.json` 已定义 `kaiwu.workspace/1`：workspaceId、name、members、metadata。
- member.ref 有两种变体：`project`（projectId）和 `engineering-package`（projectId + packageId）；两者均可带 pinned repository。
- member.path 已要求相对路径并排除绝对路径、反斜杠和 `..`，但 Schema pattern 仍允许重复分隔符、尾随分隔符等非规范形式；运行时必须进一步严格验证。
- Project Manifest 有可选 `workspaceRef.workspaceId`，Project repository 有 canonicalUrl 和可选 observedCommit。
- Project Package 具有 packageId、moduleIds、可选 manifestLocationId；Project semantic validator 已验证 Package.moduleIds 指向本 Project 内 Module。
- Project DependencyTarget 已有 `project-module`：projectId、moduleId、pinned repository。现有 Project Graph 将其保留为外部目标，不解析 Workspace 内目标。
- 当前运行时只有 Project parse/schema validation/load/semantic graph/Location Resolver；没有 Workspace parser、validator、loader、resolver 或 Workspace Graph。
- 两份 Workspace 正向 fixture 分别覆盖 monorepo Project member 与多仓 Project member；Package member 尚无运行时测试。
- 当前 Workspace Schema 不能单独表达 member.path 的完整运行时语义，需由本步骤冻结并测试。

## 3. 最终语义决策（冻结）

### 3.1 Workspace Manifest 文件与路径语义

- 固定文件名：`kaiwu.workspace.json`。
- API 必须接收调用者显式提供的绝对 Workspace root；不从当前工作目录、Git root、Project root 或成员目录反向推断。
- `member.path` 对两种 ref kind 一律表示**所属 Project Manifest 根目录**相对于 Workspace root 的 POSIX 路径；它不表示 Package 子目录。
- `path="."` 表示 Workspace root 本身就是该 Project root。
- `engineering-package` 只选择 Project 内一个 Package identity；Package 的实际 Locations 和 Module membership 仍由所属 Project Manifest 定义。不得从 member.path 推断 Package 文件夹。
- 同一个 Project 可通过多个 engineering-package members 暴露不同 Package；这些成员必须具有相同 projectId、相同规范 path 和一致 repository pin。Project Manifest 只装载一次。
- 同一个 Project 不得同时以 project member 和 engineering-package member 重复声明；完整 Project member 已包含全部 Package。
- 不同 projectId 不得声明相同规范 path，也不得在 realpath 后指向同一物理 Project root。不同 Project roots 可以有父子嵌套关系，允许 monorepo 根 Project 与子 Project 并存。
- Workspace Manifest 是成员集合的权威来源。Project.workspaceRef 是可选反向声明：未提供不构成错误；提供时必须等于当前 Workspace.workspaceId。

### 3.2 身份、Package 与 Repository pin

- memberId 在 Workspace 内全局唯一。
- 同一 Project 最多一个完整 Project member；重复声明完整 Project member 为 error。
- projectId 在 Workspace 内按唯一 Project 分组；同 Project 多 Package member 合法。
- 同一 Project 的 packageId 不得重复。
- Package member 必须在所属 Project Manifest 的 packages 中找到 packageId；缺失为 error。
- 同一 Project 的多个 member 若声明 repository pin，必须完全一致。
- Workspace member repository pin 是声明的来源约束，不代表已验证当前 Git checkout。
- 若 member pin 与 Project.repository.canonicalUrl 不一致，或 Project.repository.observedCommit 存在且与 pin.commit 不一致，返回 error。
- 若存在 pin 但 Project Manifest 没有足够的 repository/observedCommit 信息可比较，返回 warning `WORKSPACE_REPOSITORY_PIN_UNVERIFIED`。本步骤不运行 git、不读取 .git、不访问远端；实际 checkout revision 验证属于后续 source-control / execution boundary。
- 对跨 Project DependencyTarget.repository：若目标 Project 在 Workspace 中，按同一规则与目标 Project member pin 及 Project.repository 元数据比较；可验证的不一致为 error，信息不足为 warning。目标 Project 不在 Workspace 时保留 external，不访问远端。

### 3.3 跨 Project dependency 语义

- Project DependencyTarget `kind="module"` 继续由 Project semantic/graph 处理。
- `kind="project-module"` 且 target.projectId 存在于 Workspace 时，解析为 Workspace 内 Module identity `(projectId,moduleId)`；目标 Project Manifest 必须存在，目标 moduleId 必须存在。
- `kind="project-module"` 且 target.projectId 不在 Workspace 时，保留为 external edge；不报错、不下载、不尝试联网。
- Workspace 内 target Project 的 moduleId 不存在，返回 `WORKSPACE_DEPENDENCY_MODULE_NOT_FOUND` error。
- 同 Project 的 project-module target 仍是 Project-level semantic error，不在 Workspace 层绕过。
- Workspace Graph 节点覆盖已装载 Project 的全部 Module。Package member 是成员选择/组织视图，不截断 Project Graph，也不改变 Project 内部依赖的语义。
- Workspace dependency edge 保留 source Project/Module、dependencyId、target Project/Module、kind、optional、contractRef、resolution（internal/workspace/external）和来源 pointer。
- Workspace 内 required compile/runtime/build edges 组成统一 Module DAG；跨 Project required cycle 为 error。optional-only cycle 为 warning。test/peer/data-flow edges 保留，但不参与 build dependency order。

## 4. 公共 API 与数据契约

### 4.1 API

```ts
type WorkspaceResolutionBudget = Pick<
  ResolutionBudget,
  'maxMembers' | 'maxProjects' | 'maxPathEntries' | 'maxManifestBytes'
>;

interface ResolveWorkspaceOptions {
  usage?: BudgetUsage;
}

function parseWorkspaceManifest(source: string): Result<unknown>;
function validateWorkspaceManifest(value: unknown): Result<WorkspaceManifest>;
function analyzeWorkspaceManifest(manifest: WorkspaceManifest): Result<WorkspaceManifestAnalysis>;

function resolveWorkspace(
  workspaceRoot: string,
  budget: WorkspaceResolutionBudget,
  options?: ResolveWorkspaceOptions,
): Promise<Result<ResolvedWorkspace>>;
```

- 不提供无预算默认值；budget 必须为正安全整数。
- 调用开始时复制 budget；Manifest 从 JSON parse 得到，不接受可被调用者并发修改的外部对象作为 IO 输入。
- `maxMembers` / `maxProjects` / `maxPathEntries` / `maxManifestBytes` 分别限制成员记录、唯一 Project、路径枚举目录项、Workspace+Project Manifest 累计字节数。Manifest 字节只计入 `manifestBytes`，不混入 Location 普通文件的 `bytes`。
- Step 2C 与 Step 2D 的窄预算类型均为 `ResolutionBudget` 的 Pick；同一个完整 `ResolutionBudget` 对象可传给两类 Resolver。
- 调用方用 `createBudgetUsage()` 创建一次共享 usage，并通过 `resolveWorkspace(..., { usage })` 和 `resolveProjectLocations(..., { usage })` 传递同一引用；未传入时 Resolver 创建独立 usage。
- 所有计数使用原子消耗：完整 amount 超过 limit 时失败且不推进对应计数；共享 usage 在重复/组合调用间累计。
- 打开固定 Manifest 文件并通过文件句柄 stat；按 stat 大小分配受总预算限制的 Buffer，循环读取至该长度；文件缩短或读取失败即失败，文件增长不会导致无界 readFile。超预算失败且不返回 partial value。
- `analyzeWorkspaceManifest` 为纯内存函数，不执行 IO。

### 4.2 输出模型

```ts
interface WorkspaceManifestAnalysis {
  readonly projects: readonly {
    projectId: string;
    path: string;
    memberIds: readonly string[];
    packageIds: readonly string[];
    repository?: PinnedRepository;
  }[];
}

interface ResolvedWorkspaceMember {
  memberId: string;
  kind: 'project' | 'engineering-package';
  projectId: string;
  packageId?: string;
  projectRootRelativePath: string;
  projectIndex: number;
}

interface ResolvedWorkspaceProject {
  projectId: string;
  name: string;
  kind: ProjectManifest['kind'];
  rootPath: string;
  rootRelativePath: string;
  manifest: ProjectManifest;
  graph: ProjectGraph;
}

interface WorkspaceModuleIdentity {
  projectId: string;
  moduleId: string;
}

interface WorkspaceDependencyEdge {
  source: WorkspaceModuleIdentity;
  dependencyId: string;
  declaredTarget: Dependency['target']; // 保留原始 target 联合类型，不复制其字段定义
  resolvedModule?: WorkspaceModuleIdentity; // 仅内部或 Workspace 内 Module target 存在
  kind: Dependency['kind'];
  optional: boolean;
  resolution: 'internal-module' | 'workspace-module' | 'external-project' | 'non-module';
  contractRef?: Dependency['contractRef'];
  pointer: string;
}

interface WorkspaceGraph {
  projects: readonly { projectId: string; name: string; kind: ProjectManifest['kind'] }[];
  modules: readonly WorkspaceModuleIdentity[];
  edges: readonly WorkspaceDependencyEdge[];
  providerFirstOrder: readonly WorkspaceModuleIdentity[];
}

interface ResolvedWorkspace {
  workspaceId: string;
  name: string;
  workspaceRoot: string;
  members: readonly ResolvedWorkspaceMember[];
  projects: readonly ResolvedWorkspaceProject[];
  graph: WorkspaceGraph;
}
```

以上为语义形状；具体 TS 类型按生成 Schema 类型和实际 DependencyTarget 联合类型落地，不复制或重定义 Project 权威字段。外部 package/capability targets 仍保留在 ProjectGraph；WorkspaceDependencyEdge 对应保留或显式分类，禁止丢失信息。

## 5. 模块边界与文件级施工

新增：
- `src/workspace-manifest.ts`：Workspace JSON parse、Schema validate、纯内存成员语义分析。
- `src/workspace-path.ts`：POSIX member path 词法校验、逐段精确大小写定位、realpath containment。
- `src/workspace-graph.ts`：Workspace Module identity、跨 Project edge 解析、统一 DAG 与确定性 provider-first 顺序。
- `src/workspace-resolver.ts`：固定文件装载、预算、Project root 定位、Project Manifest load、Project analyze、Workspace Graph 组装和 deep freeze。
- `tests/workspace-manifest.test.ts`：Schema 后语义、身份分组、Package member、path 规则。
- `tests/workspace-resolver.test.ts`：文件系统、manifest loading、budget、项目身份、repository pin、symlink 和多 Project 关系。
- `tests/workspace-graph.test.ts`：跨 Project module resolve、external edge、循环和稳定排序。
- 更新 `src/index.ts`、README 与本任务实施记录。

复用现有：
- Project Schema/type/parse/validate/load/analyze/ProjectGraph。
- Shared Result/Diagnostic。
- Step 2C 的路径边界原则和 Location Resolver 的只读约束。
- 现有 AJV schema registry；Workspace Schema 只注册一次，不复制结构定义。

不新增第三方依赖；不修改 Project Schema/Workspace Schema，除非实现审计证明现有结构无法表达冻结语义。若必须改 Schema，先停下并给出字段级理由，不能顺手扩大范围。

## 6. 关键算法与失败路径

1. 校验 workspaceRoot 是绝对路径；realpath 并 stat directory。
2. 固定读取 `<workspaceRoot>/kaiwu.workspace.json`；确认真实 manifest 文件仍在 Workspace root 内、是普通文件；先 stat size，再按共享 `manifestBytes/maxManifestBytes` 原子消耗并读取。
3. parse JSON -> validate `kaiwu.workspace/1` -> analyze member identity/path semantics。
4. 对 member.path 做严格 POSIX 词法验证：拒绝绝对路径、反斜杠、NUL、空段、重复 slash、尾随 slash、内部 . / ..；仅 "." 表示 root。
5. 对每个唯一 projectId 按确定性顺序解析 path：逐段枚举父目录并要求名称精确匹配；realpath 后必须在 Workspace root 内；目标必须是目录；不同 projectId 不得指向相同 realpath。父子 Project root 合法。
6. 每个唯一 Project root 只读取一次 `kaiwu.project.json`；按共享 `manifestBytes/maxManifestBytes` 预算 stat/read；调用现有 Project schema validation + analyzeProjectManifest。Project Manifest projectId 必须等于 Workspace member ref.projectId。
7. 若 Project.workspaceRef 存在，必须等于 Workspace.workspaceId；否则不要求反向引用。
8. 验证 package member 引用的 packageId 存在；同一 Project 多 package members 共用同一份 Project Manifest 与 ProjectGraph。
9. 校验 Workspace member repository pin 与 Project.repository 元数据；可证明不一致 -> error；信息不足 -> warning，不运行 git。
10. 建立 Workspace Module identity 和全部内部/跨 Project DependencyEdge；Project 不在 Workspace 时保留 external；Workspace 内 target module 不存在 -> error。
11. 对所有 Workspace 内 required compile/runtime/build edges 做确定性 Kahn provider-first 排序；未消费完的节点表示跨 Project 或合并图循环，产生 `WORKSPACE_DEPENDENCY_CYCLE` error；optional edges 单独检测 optional-only cycle 并产生 warning。
12. 任何 error 返回 Result failure 且不含 value；成功输出排序并深层冻结。
13. Diagnostics 稳定排序，pointer 指向 Workspace Manifest 或对应 Project Manifest；message 不回显绝对路径、文件内容或原始异常。

核心诊断至少包含：
- WORKSPACE_ROOT_NOT_ABSOLUTE / WORKSPACE_ROOT_NOT_FOUND
- WORKSPACE_MANIFEST_NOT_FOUND / WORKSPACE_MANIFEST_READ_FAILED / WORKSPACE_MANIFEST_PATH_ESCAPE
- INVALID_WORKSPACE_JSON / INVALID_WORKSPACE_SCHEMA
- WORKSPACE_RESOLUTION_BUDGET_INVALID / WORKSPACE_RESOLUTION_BUDGET_EXCEEDED
- DUPLICATE_WORKSPACE_MEMBER_ID / DUPLICATE_WORKSPACE_PROJECT_PATH / INCONSISTENT_WORKSPACE_PROJECT_MEMBERSHIP
- INVALID_WORKSPACE_MEMBER_PATH / WORKSPACE_MEMBER_PATH_CASE_MISMATCH / WORKSPACE_MEMBER_PATH_ESCAPE / WORKSPACE_MEMBER_PATH_NOT_DIRECTORY
- WORKSPACE_PROJECT_ROOT_ALIAS
- WORKSPACE_PROJECT_MANIFEST_NOT_FOUND / WORKSPACE_PROJECT_MANIFEST_READ_FAILED / WORKSPACE_PROJECT_MANIFEST_PATH_ESCAPE
- DUPLICATE_WORKSPACE_MEMBER_ID / DUPLICATE_WORKSPACE_PROJECT_MEMBER / DUPLICATE_WORKSPACE_PACKAGE_MEMBER
- DUPLICATE_WORKSPACE_PROJECT_PATH / INCONSISTENT_WORKSPACE_PROJECT_MEMBERSHIP / WORKSPACE_REPOSITORY_PIN_CONFLICT
- WORKSPACE_PROJECT_ID_MISMATCH / WORKSPACE_PROJECT_WORKSPACE_REF_MISMATCH
- WORKSPACE_PACKAGE_NOT_FOUND
- WORKSPACE_REPOSITORY_PIN_MISMATCH / WORKSPACE_REPOSITORY_PIN_UNVERIFIED
- WORKSPACE_DEPENDENCY_MODULE_NOT_FOUND / WORKSPACE_DEPENDENCY_CYCLE / WORKSPACE_OPTIONAL_DEPENDENCY_CYCLE
- WORKSPACE_PROJECT_ANALYSIS_FAILED

安全错误与预算耗尽始终 error；不因 optional member 或 optional dependency 降级。

## 7. 体系边界与非目标

- S03 拥有 Workspace membership、Project identity matching、Workspace Graph 与跨 Project 声明解析。
- S03 不拥有 Git clone/fetch、remote repository availability、当前 checkout commit 的事实验证；repository pin 只做 Manifest 间声明一致性检查。
- S03 不读取 Project Location 文件内容；Step 2C Location Resolver 仍独立使用。
- S03 不执行任何 Command、不安装依赖、不构建、不运行测试、不部署。
- S04 拥有 Contract 内容与 conformance 语义；Workspace Graph 只保留 contractRef，不加载 Contract 文件。
- S09 拥有 Profile/Target 的外部定义与组合校验；本步骤只保留 Project 内已有引用分析结果。
- S10 拥有 Asset/Provenance 外部生命周期；本步骤不下载资产。
- S12 拥有 task-scoped Context assembly；本步骤不裁剪、排序或注入 AI Context。
- S13 拥有 source checkout、执行隔离、Git revision 事实、TOCTOU 防护和运行证据。
- 不迁移旧 Project Gate、模板、CLI 或消费者；不做兼容桥接。

## 8. 测试矩阵与验收

### Manifest / semantic
- valid monorepo 与 multi-repository Workspace fixture。
- duplicate memberId、重复完整 Project member、重复 projectId 路径不一致、同 path 不同 projectId、同 Project project/package 混用、重复 packageId。
- 多 Package member 指向同一 Project、Project 只装载一次。
- project member 与 package member 的 path 均指向 Project root；package root 不由 path 推断。
- Project.workspaceRef 缺省接受、匹配接受、不匹配拒绝。
- packageId 存在/不存在。
- 非规范路径：absolute、backslash、NUL、empty segment、重复 slash、尾随 slash、dot/dotdot；"." root 正向。

### Filesystem / safety
- root 正常、member path 正常、父子 Project roots。
- member path 大小写不匹配、symlink 内部允许、symlink escape 拒绝、broken symlink 拒绝。
- 两个不同 projectId 指向同一 realpath（含 symlink alias）拒绝。
- Project manifest missing、symlink escape、非普通文件、读取失败。
- workspace/project Manifest 总字节预算、member 数、unique project 数边界。
- 超预算无 partial value。
- resolver 不执行命令、不访问网络、不读普通 source files；仅读取固定 Workspace/Project Manifest。

### Project identity / repository
- projectId 与 ref 一致/不一致。
- repository URL、observedCommit 与 member pin 一致/不一致/信息不足。
- 同一 Project 多 package members 的 repository pin 一致/冲突。
- 明确不尝试验证真实 Git checkout commit。

### Workspace Graph
- Workspace 内 project-module dependency 成功解析。
- target Project 不在 Workspace：external 保留，不报错。
- target Project 在 Workspace 但 module 不存在：error。
- 本地 module edge 与跨 Project edge 保留 kind/optional/contractRef/source pointer。
- 跨 Project required cycle -> error；optional-only cycle -> warning。
- test/peer/data-flow edges 保留但不进入 providerFirstOrder。
- 输入 member/Project/Module 顺序变化，输出 graph/order/diagnostics 保持确定。
- 输出深层冻结，输入 Manifest 不变。

### 质量门
- Project 既有全部测试不回退；Workspace 新测试进入 PR 必需测试命令。
- TS strict、Schema/Type drift、Schema/fixtures、docs、secret scan、clean-checkout、L1 全通过。
- CI 绑定最终 PR head SHA。
- ChatGPT 独立架构审查通过后才标记 ACCEPTED。
- PR 在最新 head 的 CI 与独立架构审查通过前保持 Draft；Step 2D 验收不等于 S03 整体完成。

## 9. 迁移、风险、回滚与禁止事项

- 本步骤只新增 Workspace 运行时能力，不要求修改旧 Project 消费者。
- 不修改已冻结的 Project Model 或 Workspace Schema 的业务字段；如发现确实无法表达的缺口，先提交架构变更建议，不能在施工中自行扩 Schema。
- 不为 Workspace Resolver 复制一套 Project validator/graph；调用已有权威 API。
- 不把 Package member path 解释为 Package 子目录。
- 不把 Workspace 外部依赖误报为缺失；也不把 Workspace 内 moduleId 缺失静默降级为 external。
- 不用字符串前缀做路径 containment；不跟随逃逸 symlink；不在预算耗尽后返回 partial graph。
- 不读项目源文件、不执行 manifest command、不调用 Git CLI、不联网、不下载依赖。
- 已合并的上游步骤是 main 的既定基线；本步骤不得回滚、重复复制或擅自改写上游实现。若本步骤实现/测试/架构验收失败，保留证据并修正当前工作分支，或关闭本 PR；只有当前 PR 的 CI 与独立架构验收通过后才可合并。
