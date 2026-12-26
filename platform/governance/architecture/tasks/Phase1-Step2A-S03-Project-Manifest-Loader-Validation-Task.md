# Phase 1 / Step 2A — S03 Project Manifest Loader 与结构校验

> 状态：IMPLEMENTED — 等待独立架构最终验收
> 架构权威：`第一轮-S03-S04-统一工程语义与能力契约详细设计.md`
> 上游：Step 1 已验收的 `kaiwu.project/1` 与 Shared Diagnostic / Result
> 本步骤只实现安全加载、JSON 解析和 Schema 结构校验；不实现 Graph、跨实体语义校验、Location Resolver 或旧消费者迁移。

## 1. 目标

实现 S03 第一个可调用能力：从调用者明确提供的项目根目录加载 `kaiwu.project.json`，解析 JSON，使用 Step 1 Draft 2020-12 Schema 验证结构，并返回统一 Result / Diagnostic。成功返回 Schema 派生的 ProjectManifest；失败不返回部分模型。

## 2. 冻结 API

```ts
parseProjectManifest(source: string): Result<unknown>;
validateProjectManifest(value: unknown): Result<ProjectManifest>;
loadProjectManifest(projectRoot: string): Promise<Result<ProjectManifest>>;
```

- parse：纯 JSON 文本解析，不访问文件系统。
- validate：纯 Schema 结构校验，不访问项目文件系统。
- load：唯一 IO 入口，只从绝对 projectRoot 下读取固定文件名 `kaiwu.project.json`，然后调用 parse/validate。
- 不允许用 `process.cwd()` 猜测相对 root。
- Result / Diagnostic 从 Shared 导入；ProjectManifest 从生成类型导入；禁止手写重复 interface。
- 已统一修订架构文档 11.1 / 22.2 的 API 签名，以纯校验与 IO 分离为准。

## 3. 文件边界

```text
platform/public/contracts/shared/src/ajv.ts
platform/public/contracts/test-utils/ajv.ts                 # 只 re-export shared Ajv factory
platform/public/contracts/test-utils/registry.ts             # 复用唯一 Ajv 配置
platform/public/contracts/project-model/src/
  index.ts
  parse.ts
  validate.ts
  load.ts
platform/public/contracts/project-model/tests/
  validation.test.ts
  loader.test.ts
  fixtures/valid/
  fixtures/invalid/
```

不要创建空模块；诊断映射足够小时并入 validate.ts。Shared Ajv factory 是唯一 strict/format 配置，S03 与 Schema tests 共用；禁止在两个地方维护配置副本。

## 4. 诊断契约

稳定错误码：
- `PROJECT_ROOT_NOT_ABSOLUTE`
- `PROJECT_ROOT_NOT_FOUND`
- `PROJECT_MANIFEST_NOT_FOUND`
- `PROJECT_MANIFEST_READ_FAILED`
- `PROJECT_MANIFEST_PATH_ESCAPE`
- `INVALID_JSON`
- `INVALID_SCHEMA`

所有 code 必须符合 Shared Diagnostic 的 UPPER_SNAKE_CASE 约束。Ajv instancePath 映射为 JSON Pointer。收集所有可恢复 Schema errors，并按 pointer、code、message 稳定排序。message 不得包含原始 JSON 片段、秘密值、环境变量值、堆栈或绝对用户路径。失败结果不得含 value。

## 5. 文件系统安全

1. projectRoot 必须为绝对路径；realpath 后确认是目录。
2. 只读取固定文件名 `kaiwu.project.json`，不读取 manifest 声明的其他路径。
3. 对 manifest 文件执行 realpath；若真实路径不在真实 projectRoot 内，返回 PATH_ESCAPE。
4. 用 path.relative 的分段边界判断 containment，不得用字符串前缀判断。
5. 用户明确传入的 root symlink 可 realpath 后作为所选 root；manifest 文件 symlink 不得逃出该 root。
6. 只读 UTF-8，不执行 commands、不读取 env/secrets、不下载 repository、不扫描目录、不解析 glob。

## 6. 测试矩阵

- 最小 Project 与多语言 Project 正向验证。
- required 缺失、schema const、未知字段、enum、类型错误反向验证。
- malformed JSON 返回 INVALID_JSON，且不泄露输入内容。
- 相对 root、不存在 root、缺少 manifest、目录代替文件均返回稳定错误。
- manifest symlink 指向 root 外拒绝；指向 root 内按策略允许。
- 多个 Schema errors 全部返回且排序稳定；重复运行结果一致。
- 失败结果无 value。
- validate 是纯内存校验；不访问项目文件系统。
- Ajv strict/format 配置只有 Shared 一个权威实现。

## 7. 验收门槛

- API 签名准确；Schema 仍是 ProjectManifest 唯一结构真源。
- 无重复 ProjectManifest / Diagnostic / Result 类型。
- 所有诊断码符合 Shared Schema；不泄露敏感路径或输入。
- symlink 越界测试通过；不使用 cwd 猜 root。
- 不执行、不扫描、不下载。
- 无旧格式兼容、双读双写、迁移桥接。
- 不修改 Project Gate、模板、旧解析器或产品消费者。
- 相关测试、类型检查、contracts:check、文档检查和 L1 均通过，CI 绑定最新 SHA。

## 8. 明确不在本步骤

Module/Package/Location 跨实体引用和唯一性、Project Graph、Tarjan SCC、拓扑排序、Location glob/真实路径解析、Project Context assembler、Project Gate/模板/CLI/既有消费者迁移，以及全部 S04 运行时能力。

## 9. 施工顺序

1. 核对上游 Step 1 SHA 和 CI。
2. 收敛 Shared 唯一 Ajv factory，并让 test-utils 复用。
3. 实现纯 parse / validate。
4. 实现固定文件名、安全 root 和 symlink containment 的 load。
5. 补齐 fixtures 与安全测试。
6. 运行相关测试、typecheck、contracts:check、docs、L1。
7. 独立审查 API 纯度、诊断稳定性、路径安全和改动边界。
8. 创建 Draft PR；不合并、不进入 Step 2B。

**完成后停止，等待 ChatGPT 独立验收。**


## 10. 实施记录（2026-12-26）

- 实现入口：`project-model/src/index.ts` 导出 parse / validate / load 三个 API。
- `validateProjectManifest` 使用静态 JSON 模块导入 Schema，不在校验函数或模块初始化阶段读取项目文件系统。
- Shared Ajv2020 strict/format factory 已集中于 `shared/src/ajv.ts`；test-utils 复用同一工厂。
- `loadProjectManifest` 只读取显式绝对 root 下的 `kaiwu.project.json`；对 manifest realpath 做 root containment 检查。
- 新增 11 个 S03 parser / validator / loader 测试；覆盖具体字段 JSON Pointer 定位、诊断稳定排序；完整仓库必需测试 183 passed / 0 failed。
- 最新验证 SHA：`891a79a4c9e74f76e4b3ac3f5264437ec0c404bf`。
- GitHub Actions：`https://github.com/qinglixiong/kaiwu/actions/runs/51947615475`。
- Schema / Type drift、TypeScript strict、文档、Schema/fixtures、独立产品 clean-checkout、必需测试及 L1 10/10 均通过。
- 正式实施 PR：#36（Draft，未合并）。
- 临时集成验证 PR：#37（CI 验证完成后关闭，未合并）。
- 本记录只说明实现和 CI 证据，不替代 ChatGPT 独立架构验收。
