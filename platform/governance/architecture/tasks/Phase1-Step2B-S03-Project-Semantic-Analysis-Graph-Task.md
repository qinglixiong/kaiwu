# Phase 1 / Step 2B — S03 Project Semantic Analysis 与 Project Graph

> 状态：ACCEPTED — 实现、CI 与 ChatGPT 独立架构验收通过
> 架构责任：ChatGPT 首席架构师
> 基线：Step 2A PR #36 head `456f7bc80e659df2d33f09a47830157e7bef9b80`
> 上游：PR #35 Step 1 Schema；PR #36 Step 2A Manifest parse / structural validation
> 本步骤只处理单个 Project Manifest 内部语义完整性与模块依赖图；不实现 Workspace 多项目解析、真实文件路径解析、远程依赖下载或旧消费者迁移。

## 1. 定位、目标与非目标

### 目标

让 S03 能从一个结构合法的 `kaiwu.project/1` Manifest 中验证工程实体引用、建立稳定索引、构建有类型的模块依赖图，并确定性地识别强依赖循环和依赖顺序。

成功状态：
- 所有 Project 内部引用均可解析，或产生明确、可定位的诊断；契约引用使用独立的 `INVALID_CONTRACT_REFERENCE` 错误码；
- moduleId / locationId / packageId 等实体身份唯一；
- 图保留依赖种类、可选性、目标类型、契约引用和来源 JSON Pointer；
- 强制 compile/runtime/build 依赖无循环；
- 返回稳定、可复现、与输入数组排列无关的 Graph；
- 不读取项目文件系统、不执行命令、不访问网络、不改变 Manifest。

### 非目标

- Workspace Manifest loader、跨 Workspace 成员解析和跨 Project 联合图；
- Location glob、realpath、文件扫描、entrypoint/publicExports 与 Location include/exclude 范围的路径包含性，以及 entrypoint 实际存在性（这些属于下一步 Location Resolver）；
- 外部包管理器解析、版本下载、S04 Contract 内容校验；
- S09 Profile/Target、S10 Asset/Provenance、S13 Evidence 的外部实体加载；
- Project Context Snapshot、Studio、Project Gate、模板和旧消费者迁移；
- 旧 Schema/API 兼容。

## 2. 现状事实审计

审计基线为 Step 2A 分支 `456f7bc8`：
- Project Schema 已定义 modules、packages、locations、sourcePolicy、profileRefs、targetRefs、projectContracts、capabilityRefs、assetRefs、commands、environment、instructionRefs。
- Module 已有 locationIds、publicInterfaces、dependencies、projectContractRefs、provides、consumes、targetRefIds。
- Dependency 已有四类 target（module / project-module / external-package / capability）和六类 kind（compile / runtime / build / test / peer / data-flow）。
- Package、Location、ProjectContract、Profile/Target、Command、Instruction 均包含跨实体 ID 引用。
- Workspace Schema 独立定义成员关系，不属于单 Project Manifest。
- 当前运行时只有 parse / structural validate / safe load；没有 semantic validator、索引器或 Graph builder。
- 当前两份有效 Project fixture 的 modules 均为空；现有测试没有覆盖真实模块依赖图、悬空引用、重复实体 ID 或循环依赖。
- JSON Schema 的 uniqueItems 只比较数组元素值，不能替代按 moduleId 等业务键的唯一性检查。

### 现有架构文档冲突

第 20.6 节将 capability DependencyTarget 定义为 `{ kind: 'capability'; capabilityRefId }`，第 25.1 节却写成 `{ kind: 'capability'; capabilityId; contractVersion }`。Step 1 Schema 实际采用第 20.6 节形式。依据第 26 节“第 20、21 节为最终字段权威”，本步骤保持 Schema 与第 20.6 节，不改公共字段；第 25.1 节只做文档纠正，避免执行者误改 Schema。

## 3. 最终目标模型

### 3.1 单一权威与派生关系

- Project Manifest 仍是 Project 内工程声明的唯一权威事实源。
- 所有索引、节点、边、逆向消费者表和拓扑顺序都是内存派生视图，不持久化、不回写 Manifest。
- Project Graph 的节点只包含 Project 内 Module。
- Package membership、Location ownership、Contract/Capability 引用是语义关系；不把它们伪装成模块构建依赖边。
- 外部 Project / external package / S04 capability 内容不被下载或内联；保留声明目标及 unresolved/external 分类。

### 3.2 身份与唯一性

在各自命名空间内验证唯一性：
- modules.moduleId
- packages.packageId
- locations.locationId
- profileRefs.refId
- targetRefs.refId
- projectContracts.id
- capabilityRefs.refId
- commands.commandId
- instructionRefs.instructionId
- 每个 Project 内 DependencyEdge.id 全局唯一

不要求不同实体类型之间的字符串 ID 互不相同；不以 name 推断身份；不擅自要求 Module name 全局唯一。Asset reference 使用 `assetId + assetVersion` 识别同一引用，禁止完全重复项。

### 3.3 必须验证的本地引用

| 来源 | 引用目标 |
|---|---|
| module.locationIds | locations.locationId |
| location.ownerModuleId | modules.moduleId |
| package.moduleIds | modules.moduleId |
| package.manifestLocationId | locations.locationId |
| package.profileRefId | profileRefs.refId |
| package.projectContractRefs | projectContracts.id |
| module.publicInterfaces(project-contract) | projectContracts.id |
| module.publicInterfaces(capability-contract) | capabilityRefs.refId |
| module.dependencies(target=module) | modules.moduleId |
| module.dependencies(target=capability) | capabilityRefs.refId |
| module.dependencies.contractRef | projectContracts.id 或 capabilityRefs.refId（按 kind） |
| module.projectContractRefs | projectContracts.id |
| module.provides / consumes | capabilityRefs.refId |
| module.targetRefIds | targetRefs.refId |
| sourcePolicy.languages.locationIds | locations.locationId |
| projectContracts.locationId | locations.locationId |
| projectContracts.consumers | modules.moduleId |
| profileRefs.scope | module / package / command 对应 ID；project scope 不带 id |
| targetRefs.profileRefId | profileRefs.refId |
| targetRefs.scope | module / package / command 对应 ID；project scope 不带 id |
| commands.workingDirectoryLocationId | locations.locationId |
| commands.requiredTargetRefId | targetRefs.refId |
| commands.environmentRefs | environment[].name |
| instructionRefs.locationId | locations.locationId |
| instructionRefs.scope + targetId | 对应 module / package / command ID；project scope 不带 targetId |

跨体系引用边界：
- workspaceRef.workspaceId、profileId、targetId、capabilityId、assetId、provenanceRef、runnerRef、timeoutPolicyRef 等 owner-managed identity 不在本步骤加载外部定义；仅验证本地 reference ID 的存在性。
- dependency.target=project-module 必须有 pinned repository commit（结构 Schema 已要求），作为外部 unresolved reference 保留；不下载、不验证远端内容。
- dependency.target=external-package 保留生态、名称、版本声明；版本解析归包管理器/S09。

### 3.4 关系一致性规则

- Module.locationIds 中每个 Location 必须存在；若 Location.ownerModuleId 已声明，必须与其唯一 owner 的关系一致。
- Location.ownerModuleId 指向存在的 Module；ownerModuleId 为空表示未声明单一 owner，不推断归属。
- Package.moduleIds 中所有 Module 必须存在；一个 Module 可被多个 Engineering Package 组织，不擅自施加单 Package 限制。
- Package.manifestLocationId、ProjectContract.locationId 必须指向 Location。
- Profile scope / Target scope / Instruction scope 必须与对应实体存在性一致；project scope 不得携带实体 ID。
- Target.profileRefId 必须存在。
- Dependency target=module 不得引用自身以外的未知 Module；自依赖作为循环报告。
- capability target、provides、consumes、publicInterfaces 和 capability-contract contractRef 均按 capabilityRefs.refId 解析；不把 capabilityId 当本地 refId。
- project-contract contractRef/publicInterfaces 必须解析到 projectContracts.id。
- `provides` 与 `consumes` 是能力角色声明，不根据二者字符串相同自动推断模块之间的依赖边。

## 4. Project Graph 与算法

### 4.1 图数据

只构建 Module 节点与 DependencyEdge 声明边。

`ProjectGraph` 最小输出：
- projectId；
- nodes：moduleId、name、kind；
- edges：sourceModuleId、dependencyId、target（保留原始 discriminated target）、kind、optional、contractRef（如有）；
- dependencyOrder：强制 compile/runtime/build 依赖的 provider-first 稳定顺序。

所有节点按 moduleId 字典序排序；边按 sourceModuleId、dependencyId 排序；不得依赖对象键顺序或输入数组顺序。Graph edge 不包含基于数组下标的 sourcePointer，避免输入数组重排改变 Graph 输出；诊断仍使用原始 Manifest JSON Pointer 定位。Graph 为内存不可变输出，不增加 Schema 持久化契约。

### 4.2 边分类

- compile / runtime / build：工程依赖图；方向统一为 consumer → provider。
- test：独立 test dependency projection；不得混入生产/构建循环判定。
- peer：保留为声明引用，不参与本地拓扑排序；实际解析归语言工具链。
- data-flow：独立数据流关系；不得混入构建 DAG。若数据流 SCC 没有边级 contractRef 解释，给出 warning；有明确契约引用时允许作为显式反馈环保留。
- project-module / external-package / capability target 不创建伪造的本地 Module 节点；作为外部引用边保留。

### 4.3 循环与排序

- 对非 optional 的 compile/runtime/build 边构建强制依赖图。
- 使用 Tarjan SCC，复杂度 O(V + E)；返回所有循环 SCC，并为每个 SCC 生成一个确定性的 witness cycle path（不枚举指数级所有简单环）。
- 强制依赖 SCC（大小大于 1 或自环）产生 error，Diagnostic.pointer 指向形成环的 DependencyEdge。
- 只包含 optional 边才形成的循环产生 warning，不阻断 Graph；optional 是边修饰符，不是依赖 kind。
- test-only SCC 单独检测并作为 warning 呈现，不得误报成生产构建环。
- data-flow SCC 按 4.2 规则处理。
- 对无强制环的强制图执行 Kahn 拓扑排序；因为原始方向为 consumer → provider，输出顺序反转为 provider-first。每轮候选队列以 moduleId 字典序排序，确保确定性。
- 若强制图存在环，返回失败 Result，不返回部分 Graph；诊断仍列出全部循环 SCC。
- 总复杂度 O(V + E)，稳定排序的排序开销单独计入，禁止对每条边重复全图扫描。

## 5. API 与错误契约

保留 Step 2A API 不变，新增：

```ts
analyzeProjectManifest(
  manifest: ProjectManifest
): Result<ProjectGraph>;
```

- 输入必须是已通过 `validateProjectManifest` 的 ProjectManifest；本 API 不重复解析 JSON 或重跑 Ajv。
- 纯内存、确定性、无 IO、无网络、无环境变量读取。
- 结构合法但语义错误：`ok:false`，只返回 diagnostics，不返回部分 Graph。
- 有 warning 无 error：`ok:true`，返回完整 Graph 和 warnings。
- 不复制或重新定义 ProjectManifest / Diagnostic / Result 类型；ProjectGraph 是派生 API 类型，不是第二份 Manifest。
- Diagnostics 使用 Shared Diagnostic，按 pointer、code、message 稳定排序；不包含绝对路径、秘密值或完整 Manifest。

建议稳定错误码：
- `DUPLICATE_ENTITY_ID`
- `DUPLICATE_DEPENDENCY_ID`
- `UNRESOLVED_REFERENCE`
- `INVALID_SCOPE_REFERENCE`
- `INCONSISTENT_LOCATION_OWNERSHIP`
- `INVALID_DEPENDENCY_TARGET`
- `INVALID_CONTRACT_REFERENCE`
- `INVALID_CAPABILITY_ROLE`
- `DEPENDENCY_CYCLE`
- `OPTIONAL_DEPENDENCY_CYCLE`（warning）
- `TEST_DEPENDENCY_CYCLE`（warning）
- `UNDECLARED_DATA_FLOW_CYCLE`（warning）

错误 message 面向安全诊断；程序判断只使用 code / pointer，不解析 message。

## 6. 模块边界与依赖方向

逻辑模块，不拆包、不建服务：
- `src/semantic.ts`：按实体类型建立索引、唯一性检查、本地引用完整性、关系一致性和 Diagnostic。
- `src/graph.ts`：从已验证 Manifest 构建 Module nodes/edges、SCC、witness cycle 和 provider-first order。
- `src/analyze.ts`：协调 semantic validation 与 graph construction；有 error 时不返回 Graph。
- `src/index.ts`：导出公共 API 与派生 Graph 类型。
- 依赖方向：analyze → semantic + graph；graph 不反向依赖 loader；semantic 不访问文件系统；parse / validate / load 不依赖 analyze。

若实现规模证明 semantic 与 graph 合并更清晰，可合并文件；禁止为了形式拆分创建空模块或单函数目录。

## 7. 施工文件与实施顺序

基于 Step 2A 分支创建独立 Step 2B 分支；PR stacked on #36，不合并 #35/#36。

预计文件：
- 新增 `project-model/src/semantic.ts`
- 新增 `project-model/src/graph.ts`
- 新增 `project-model/src/analyze.ts`
- 更新 `project-model/src/index.ts`
- 新增 `project-model/tests/semantic.test.ts`
- 新增 `project-model/tests/graph.test.ts`
- 新增真实有效/无效 Project fixtures（至少一个 3+ Module、多 Package、多 Location、有 compile/runtime/test/data-flow/optional 边的样例）
- 更新 Project Model README，明确结构校验与语义分析是两个阶段
- 更新本任务书实施记录
- 修正详细设计文档第 25.1 节 capability target 类型文字，使其与第 20.6 节和已冻结 Schema 一致；不改 Schema 字段。

顺序：
1. 修正文档中的唯一字段冲突，冻结诊断码和图语义。
2. 建立实体索引与唯一性检查。
3. 实现本地引用完整性与关系一致性。
4. 实现 Module nodes/edges 和外部引用分类。
5. 实现 Tarjan SCC、witness cycle、provider-first deterministic topological order。
6. 补齐语义与图测试、真实 fixtures。
7. 更新 README / task record。
8. 执行相关测试、typecheck、contracts:check、docs、clean-checkout、L1。
9. ChatGPT 独立架构验收；PR 保持 Draft，不合并。

## 8. 测试矩阵与量化验收

必须覆盖：
- 重复 moduleId / packageId / locationId / refId / commandId / instructionId / dependencyId。
- 每一种本地引用的存在与悬空情况。
- scope kind 与目标 ID 不匹配、project scope 错带 ID。
- Location.ownerModuleId 与 Module.locationIds 不一致。
- capabilityRefId / projectContract id 混淆。
- 单节点自循环、双节点环、多节点环、多个互不相连 SCC。
- optional-only cycle 不阻断；required cycle 阻断。
- test-only cycle 不误报生产循环。
- data-flow feedback 有/无 contractRef。
- peer、external-package、project-module 不伪造本地节点；跨项目引用 commit pin 保留。
- provider-first 顺序正确；相同输入重复执行输出字节级稳定；打乱 Manifest 数组顺序输出不变。
- 失败 Result 不含 Graph；warning-only Result 保留 Graph。
- 大图压力测试：至少 5,000 Module / 20,000 edges，目标 O(V+E) 级完成；测试不依赖固定毫秒阈值，记录基准并避免明显超线性退化。

验收门槛：
- 所有本地引用均被覆盖；
- 所有重复 ID 测试均通过；
- SCC、环路 witness、排序算法测试通过；
- 183 个现有必需测试不得回退；
- TS strict、Schema/Type drift、文档、clean-checkout、L1 全通过；
- CI 证据必须绑定最终 PR head SHA；
- 不改旧消费者、不合并任何 PR。

## 9. 安全、隐私、失败与回滚

- 本步骤纯内存分析，不读取项目路径、不执行任何 command、不读取 env/secret、不访问网络。
- 对任意输入数组规模设合理上限应由调用方/未来运行层控制；本步骤不得引入未经设计的任意截断。
- 所有诊断均可定位 JSON Pointer；不得在 message 中回显敏感值。
- 算法必须避免递归深度依赖用户图深度；Tarjan 可用显式栈实现，或证明递归上限安全。
- 只读分析，不修改输入对象；测试冻结输入并断言未变更。
- 回滚只撤销 Step 2B 独立分支/PR；不 force-push，不改写 Step 2A 或 Step 1 历史。

## 10. 实施记录（2026-12-26）

已提交到 Step 2B 独立分支：
- `src/semantic.ts`：实体 ID 索引、重复身份检测、Project 内部引用完整性、scope、CapabilityReference role、环境变量名唯一性与 Location ownership 检查；资产引用按 assetId + assetVersion 去重。
- `src/graph.ts`：确定性 Module nodes/edges、迭代式 Tarjan SCC、cycle witness、provider-first Kahn 排序；区分强制、optional、test、data-flow 边。循环 witness 按 SCC 过滤预建邻接索引，避免每个 SCC 重扫全图。
- `src/analyze.ts`：新增 `analyzeProjectManifest(ProjectManifest): Result<ProjectGraph>`，先做语义检查，再构图；错误时不返回部分 Graph。
- `src/index.ts`：导出 API 与派生 Graph 类型。
- 新增 semantic / graph 测试，覆盖重复 ID、悬空引用、Capability role、Provider-first 顺序、必需/可选/test/data-flow 环、外部 package 边、输入顺序稳定性；README 已说明 API 边界。
- 已修正文档第 25.1 节 capability target 字段与冻结 Schema 的冲突。

最终验收：
- 最终验证 SHA：`cb808d5b8101c0ef320330bc38069acf9a2ad262`。
- GitHub Actions：`https://github.com/qinglixiong/kaiwu/actions/runs/51949632291`。
- 必需测试：183 passed / 0 failed；L1：10/10。
- Secret scan、TypeScript strict、Schema/Type drift、文档、Schema/fixtures、独立产品 clean-checkout 全部通过。
- 5,000 Module / 19,990 dependency edges 压力测试通过；输入不可变和 Graph 深层冻结/引用隔离测试通过。
- ChatGPT 独立审查确认：S03 本地引用覆盖、Capability role、Location ownership、Tarjan SCC、循环 witness、provider-first 稳定排序、外部引用边界与纯内存分析边界符合本任务设计。
- 正式实施 PR：#38（Draft，未合并）；上游 #36 / #35 仍保持 Draft，未合并。
- Workspace 多项目解析、Location Resolver、远程依赖解析和旧消费者迁移明确留在后续步骤，不作为本步骤未完成项。

本步骤验收结论：Step 2B 的定义范围已完成。不得将其扩大解释为 S03 全部完成。
