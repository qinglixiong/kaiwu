# Phase 1 / Step 2C — S03 Location Resolver

> 状态：ACCEPTED — ChatGPT 独立架构验收与最新 CI 均通过
> 架构 Owner：ChatGPT（Kaiwu 首席架构师）
> 上游基线：Step 2B head 9b0b148cbab98d1cb2ef6db9c4841b72d0c35cd5
> 上游 PR：#38（Draft，未合并）
> 本步骤只解析单个 Project 的 Location 与真实文件系统；不实现 Workspace 多项目成员解析、远程仓库下载、命令执行或文件内容读取。

## 1. 成功定义

给定调用者明确传入的绝对 Project root、结构有效且语义引用闭合的 ProjectManifest，以及调用者提供的资源预算，Resolver 返回确定性的只读文件系统事实：
- 每个 Location 的词法路径、真实路径、类型和匹配文件清单；
- symlink、大小写冲突、路径逃逸、断链、缺失和预算问题的稳定 Diagnostic；
- Module entrypoint 与所属 Location 的包含关系；
- SourcePolicy language 到 source files 的显式映射；
- 仅返回路径和文件元数据，不返回文件内容。

Resolver 不修改 ProjectManifest，不执行任何命令，不读取环境变量/密钥，不下载依赖，不推断项目 root，不把不完整扫描结果作为成功结果。

## 2. 冻结公共 API

~~~ts
interface LocationResolutionBudget {
  maxFiles: number;
  maxEntries: number;
  maxDepth: number;
  maxBytes: number;
}

interface ResolvedLocationFile {
  relativePath: string;      // 相对 Project root 的 POSIX 路径
  absolutePath: string;      // 调用者可用于后续显式读取
  realPath: string;          // 已验证的真实路径
  sizeBytes: number;
}

interface ResolvedLocation {
  locationId: string;
  status: 'resolved' | 'missing' | 'unavailable';
  kind: Location['kind'];
  required: boolean;
  path: string;
  absolutePath: string;
  realPath?: string;
  entryType?: 'file' | 'directory';
  files: readonly ResolvedLocationFile[];
}

interface ResolvedSourceFile {
  relativePath: string;
  languageRefId: string;
  language: string;
  extension: string;
}

interface ResolvedLocations {
  projectRoot: string;
  locations: readonly ResolvedLocation[];
  sourceFiles: readonly ResolvedSourceFile[];
}

resolveProjectLocations(
  projectRoot: string,
  manifest: ProjectManifest,
  budget: LocationResolutionBudget,
): Promise<Result<ResolvedLocations>>;
~~~

- API 只接受绝对 Project root；root 先 realpath 并确认目录。
- budget 四项均由调用者显式提供：maxFiles/maxEntries/maxBytes 必须为正整数，maxDepth 为非负整数；不设置隐式无限默认值。
- 调用开始时复制 Manifest 和 budget，后续调用者修改原对象不影响本次解析。
- maxEntries 计数所有被枚举的目录项（包括目录、文件和 symlink）；maxFiles 计数最终选中的普通文件；maxBytes 计数最终选中文件的 stat.size 总和；maxDepth 以 Location root 为深度 0。
- 任一预算耗尽返回 error Diagnostic，失败结果不得含 value；不得静默截断或返回 partial success。
- Resolver 对 Manifest 做必要的结构/引用前置检查；不重复运行 Module dependency cycle 判定。输入对象保持不变。
- 所有输出数组按稳定 POSIX relativePath / locationId 字典序排序；输出对象和数组深层冻结。

## 3. 路径和 Location 语义

### 3.1 Location.path

- 只允许 POSIX 相对路径；拒绝绝对路径、反斜杠、NUL、空路径段、重复分隔符、内部 . / .. 段和规范化后越界。
- 唯一表示 Project root 的路径是 .。
- 词法解析后再逐段读取目录项并确认大小写精确匹配；不能依赖 Windows/macOS/Linux 的隐式大小写行为。
- Location root 可为普通文件或目录；不存在时按 required 产生 error/warning。
- Location root 本身若为 symlink，只有 realpath 仍位于 Project root 内才允许；其 realpath 成为该 Location 的实际边界。
- Location 子项 symlink 的 realpath 必须同时位于 Project root 和该 Location 的 real root 内；即使仍在 Project root 内、但跳出声明的 Location root，也拒绝。

### 3.2 include / exclude

采用 Kaiwu 自己冻结的可移植 Glob 子集，不暴露第三方库全部语法：
- pattern 相对 Location root，使用 POSIX /；
- * 匹配单个路径段内零个或多个字符；? 匹配单个路径段内一个字符；
- ** 只能作为完整路径段，匹配零个或多个路径段；例如 **/*.ts 同时匹配 root 与子目录中的 ts 文件；
- 支持字符类 [abc] 和否定字符类 [!abc]；字符类不得匹配 /；
- 其他字符按字面量匹配；匹配区分大小写并包含 dotfiles；
- 禁止空 pattern、绝对 pattern、反斜杠转义、NUL、. / .. 段、重复/尾随分隔符、以 ! 开头的 glob negation；不支持 brace expansion、extglob、tilde、正则和 glob negation。
- include 为空表示所有普通文件；include 非空表示匹配任一 include。
- exclude 匹配优先级最高；匹配文件时排除该文件，匹配目录路径时排除整个目录子树。
- 目录遍历不因 include 未匹配而提前剪枝；所有遍历受预算限制。对被排除的 symlink 仍不得越界跟随。
- 对文件型 Location，匹配路径使用该文件 basename。

## 4. 符号链接、大小写和遍历

- 使用 lstat 区分 symlink 与普通文件/目录；symlink 必须 realpath 后进行分段 containment 检查。
- 不跟随断链；返回 LOCATION_BROKEN_SYMLINK。
- symlink 目标越过 Project root 或 Location real root：LOCATION_SYMLINK_ESCAPE，始终 error，不受 required=false 降级。
- 目录 symlink 回到当前祖先：LOCATION_SYMLINK_CYCLE error。
- 同一 real directory 经不同逻辑路径重复访问：只遍历一次并返回 LOCATION_SYMLINK_ALIAS warning，避免重复输出和循环。
- 每个被遍历目录检查大小写折叠后的重名项；冲突返回 LOCATION_CASE_COLLISION error，不按宿主文件系统猜测其可移植性。
- 目录项按原始 UTF-8 名称稳定排序；路径使用 POSIX 分隔符。
- 遍历串行/有界，不并发打开大量文件描述符。
- 不读取文件内容；仅使用 lstat/stat 获取类型和 size。
- 本 API 是只读解析器，不是对抗并发恶意修改文件系统的 sandbox。执行时的隔离与 TOCTOU 防护归 S13 Runner；Resolver 每次跟随 symlink 前重新 realpath 和 containment 检查。

## 5. required、文件类型与 SourcePolicy

- Location root 不存在：required=true -> LOCATION_REQUIRED_MISSING error；required=false -> LOCATION_OPTIONAL_MISSING warning。
- required 只约束 Location root 是否存在；当 include 非空时，若没有任何文件匹配，required=true -> LOCATION_REQUIRED_NO_MATCH error，required=false -> warning。空 include 的空目录是有效存在的 Location。
- kind 是语义分类，不隐式改变 required 规则、不触发内容读取。
- Module.entrypoints 视为 Project-root-relative 文件路径：必须存在、必须落在该 Module 声明的至少一个 Location 内，并且必须通过该 Location include/exclude 选择规则。
- SourcePolicy.language.locationIds 必须引用 kind=source 的 Location。
- extensions 与 extensionlessFileNames 用于将匹配 source files 映射到 languageRefId；同一文件映射到多个不同语言时 AMBIGUOUS_SOURCE_LANGUAGE error；无匹配语言的 source 文件返回 UNCLASSIFIED_SOURCE_FILE warning。
- 扩展名匹配大小写敏感，统一按 POSIX basename 后缀处理；不推断语言、不根据文件内容探测语言。
- ProjectContract、Instruction、Package manifest、Command working directory 等引用仍由已有语义引用校验闭合；本步骤只对 Module entrypoints 和 SourcePolicy 做文件存在/范围验证。Command 不执行。

## 6. Diagnostic 代码

至少包含：
- PROJECT_ROOT_NOT_ABSOLUTE
- PROJECT_ROOT_NOT_FOUND
- INVALID_PROJECT_MANIFEST
- INVALID_LOCATION_PATH
- INVALID_LOCATION_GLOB
- LOCATION_REQUIRED_MISSING
- LOCATION_OPTIONAL_MISSING
- LOCATION_NO_MATCH
- LOCATION_RESOLUTION_BUDGET_INVALID
- LOCATION_PATH_NOT_FILE_OR_DIRECTORY
- LOCATION_PATH_CASE_MISMATCH
- LOCATION_PATH_ESCAPE
- LOCATION_SYMLINK_ESCAPE
- LOCATION_BROKEN_SYMLINK
- LOCATION_SYMLINK_CYCLE
- LOCATION_SYMLINK_ALIAS
- LOCATION_CASE_COLLISION
- LOCATION_UNPORTABLE_ENTRY_NAME
- LOCATION_RESOLUTION_BUDGET_EXCEEDED
- ENTRYPOINT_NOT_FOUND
- ENTRYPOINT_OUTSIDE_MODULE_LOCATIONS
- ENTRYPOINT_EXCLUDED
- SOURCE_POLICY_LOCATION_KIND_MISMATCH
- AMBIGUOUS_SOURCE_LANGUAGE
- UNCLASSIFIED_SOURCE_FILE
- LOCATION_READ_FAILED

Diagnostic 必须有稳定 code/severity/message/pointer/subjectRef；pointer 指向 Manifest JSON Pointer；不得在 message 中输出绝对用户路径、文件内容、密钥、环境变量值或原始异常堆栈。IO error 按 required 决定 error/warning；安全越界、无效 Glob、case collision、预算耗尽始终 error。

## 7. 模块边界与实现文件

~~~
platform/public/contracts/project-model/src/
  locations.ts           # public orchestration API, Result, deep freeze
  location-path.ts       # POSIX lexical validation, containment, path conversion
  location-glob.ts       # portable glob parser/compiler/matcher
  location-walk.ts       # bounded deterministic traversal, symlink and collision checks
  source-policy.ts       # entrypoint containment and language classification
  index.ts               # export resolveProjectLocations and public types
platform/public/contracts/project-model/tests/
  locations.test.ts
  location-glob.test.ts
  source-policy.test.ts
platform/governance/architecture/tasks/
  Phase1-Step2C-S03-Location-Resolver-Task.md
~~~

如果实现规模证明某个 helper 不需要独立模块，可由 ChatGPT 合并文件；禁止为了目录形式主义制造空壳层。Resolver 不修改 Schema 的语义 Owner，不引入第三方 Glob 依赖，不修改旧 Project Gate、模板、CLI 或消费者。

## 8. 关键算法

1. 验证 root 绝对路径，realpath 并 stat directory。
2. 调用纯内存 Project Schema 与本地引用校验；验证预算。
3. 预编译所有 Location include/exclude patterns；先拒绝非法 pattern。
4. 对每个 Location 做 POSIX lexical validation，逐段精确匹配目录项，realpath root 并确认 root containment。
5. 若 Location root 为 file，作为单文件处理；若为 directory，执行稳定 DFS。
6. 每次枚举目录项先增加 maxEntries，检查大小写冲突；按 logical relative path 执行 include/exclude；lstat 并对 symlink 做 realpath + Location root containment。
7. 使用 ancestor realpath set 检测环；全局 per-location visited real directory set 防止 alias 重复遍历。
8. 对选中的普通文件增加 maxFiles/maxBytes；超预算立即失败且不返回 value。
9. 建立 LocationId -> resolved files 索引，校验 Module.entrypoints 的存在、Location 所属和 include/exclude。
10. 按 SourcePolicy 做 source-kind 校验、扩展名分类和多语言冲突检测。
11. 对 diagnostics 稳定排序；存在 error 时返回失败且无 value；否则返回深层冻结的 ResolvedLocations（可带 warning）。

复杂度目标 O(E + F×P)，E 为枚举目录项，F 为选中文件，P 为单 Location glob 数；不得对每个文件重新扫描全项目。预算使最坏工作量有界。

## 9. 测试矩阵

### Glob
- *、?、**、**/*.ts、root-level 匹配；
- include 空、多个 include、exclude 覆盖 include；
- 非法绝对路径、反斜杠、空段、. / ..、否定语法；
- 字面量括号/花括号不被误解释为扩展语法；
- 字符类、否定字符类、dotfiles、大小写敏感；多次运行输出稳定。

### 文件系统安全
- 正常目录、单文件 Location、root .；
- root 外路径、绝对路径、内部 dot segment、重复 slash；
- root symlink 安全/越界；
- 文件/目录 symlink 在 Location 内允许；
- symlink 跳出 Location 但仍在 Project root 内拒绝；
- symlink 跳出 Project root 拒绝；
- broken symlink、ancestor cycle、duplicate real-directory alias；
- 大小写冲突与大小写不精确路径；
- permission/read errors；
- 项目树中无文件内容被读取（通过只读实现审查及测试替身验证）。

### 语义
- required missing error、optional missing warning；
- include 非空无匹配、include 空的空目录；
- Module entrypoint 正常、缺失、落在未声明 Location、被 exclude；
- SourcePolicy 引用非 source Location；
- extension / extensionless 映射；
- 一个文件映射两个语言；
- 未分类 source file warning；
- manifest 输入冻结且不被修改。

### 资源预算
- maxFiles、maxEntries、maxDepth、maxBytes 分别触发；
- budget 非法值；
- 任一预算耗尽不得返回 partial value；
- 大目录与深目录压力测试。

## 10. 验收门槛

- 公开 API 和数据类型与本任务冻结设计一致。
- 不执行、不下载、不读文件内容、不读取 env/secrets。
- 所有路径边界均使用分段 containment，不用字符串前缀。
- Symlink 必须在 Project root 和 Location root 双重边界内。
- Glob 语法有限、明确、跨平台、无依赖扩张。
- required/optional 诊断语义稳定。
- SourcePolicy 与 Module entrypoint 验证覆盖完整。
- 输入不可变、输出深层冻结、结果稳定排序。
- 预算触发失败时没有 partial success。
- 相关测试、TypeScript strict、contracts:check、docs、独立产品 clean-checkout、全量测试和 L1 质量门通过，且 CI 绑定最新 head SHA。
- PR 保持 Draft，不合并，不进入 Workspace Resolver 或 S04 Contract resolver。

## 11. 非目标

- Workspace 多 Project 成员解析与跨 Project Location Resolver。
- 远程仓库 clone/fetch、Git submodule、package install。
- 命令执行、构建、测试、部署。
- 文件内容读取、内容摘要、AI Context 组装。
- 旧 Project Gate、模板、CLI 和既有消费者迁移。
- S12 Project Context Snapshot assembler。
- S13 沙箱执行与 TOCTOU 对抗性隔离。

## 12. 回滚

所有实现限于独立 Step 2C 分支和 Draft PR；不 force-push、不改 main、不合并上游 PR。若验收失败，关闭本 Draft PR 并保留分支与提交，修正后重新验证。不得通过放宽密钥扫描、类型检查或安全测试解决失败。


## 13. 最终实施与验收记录（2026-12-26）

- 最终 head SHA：`69a11a2472d92932b8da04bdf9cfed9a2ff2da9d`。
- 正式 Draft PR：#40 — https://github.com/qinglixiong/kaiwu/pull/40
- 最新验证：GitHub Actions run #51952622247 — https://github.com/qinglixiong/kaiwu/actions/runs/51952622247
- 必需测试：240 passed / 0 failed / 0 skipped。
- L1 质量门：10/10。
- JSON Schema 派生 TypeScript 类型漂移检查：通过。
- 第一方 TypeScript 严格检查：通过。
- 文档入口与链接、Schema/fixtures、Read-only source inventory、独立产品 clean-checkout：全部通过。
- PR Checks 中已正式加入 project-model/tests/*.test.ts，Location Resolver 的 Glob 与文件系统安全测试不再游离于必需 CI 之外。
- 不新增第三方依赖；Glob 子集由受限编译器实现并有独立语法测试。
- 最终实现覆盖：路径词法/realpath 双重边界、流式 maxEntries 预算、maxFiles/maxDepth/maxBytes、符号链接越界/循环/别名、大小写冲突、被排除目录子树剪枝、Module entrypoint、SourcePolicy、请求快照和深层不可变输出。
- ChatGPT 独立架构审查：通过。确认实现与本任务冻结 API、路径安全边界、Glob 语法、资源预算、SourcePolicy/entrypoint 语义及非目标边界一致；没有把 Workspace Resolver、命令执行、文件内容读取、远程依赖或旧消费者迁移混入本步骤。
- 临时集成验证 PR #41 已关闭，未合并；正式 PR #40 仍 Draft，未合并。

**验收结论：S03 Step 2C Location Resolver 已完成并通过独立架构验收。** 这不代表 S03 整体完成；下一步仍需独立设计 Workspace 多 Project 解析及后续工程事实投影边界。
