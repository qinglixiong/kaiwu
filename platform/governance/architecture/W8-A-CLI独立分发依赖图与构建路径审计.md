# W8-A：CLI 独立分发依赖图与构建路径审计

> 状态：已完成源码级只读审计；未运行本地构建/测试。
> 审计基线：`main` @ `836c7f5b3b131ca76b9ec7bc4b483c62e9fd69fa`。
> 所属专项：W8（独立 ESM CLI）。
> 本文是对 W8 设计稿的实施前证据补充，不改变现有命令行为，不代表 CLI 已可独立安装。

## 1. 执行结论

当前 CLI 已经有清晰的用例层和稳定的人机命令接口，但它仍运行在 monorepo 源码拓扑中。独立分发的主要阻断不是 CLI 命令本身，而是三类资源/代码依赖：

1. 项目用例直接依赖平台生成器源码。
2. 工作区与项目用例直接依赖公开 Project Model 源码及其 Node/AJV/JSON Schema 依赖。
3. 项目创建、路径安全和模板选择依赖平台仓库根目录与仓库内模板布局。

本轮审计建议：**先做依赖边界拆分，不要先引入 bundler，也不要先搬迁整个 manager 目录。** 现有 TypeScript 配置已经启用 `rewriteRelativeImportExtensions`，根包使用 NodeNext ESM；当前没有任何打包器依赖。下一步应先用现有 TypeScript 编译器验证“保留模块边界 + 复制资源”的最小发布产物路径，再决定是否需要 bundler。此结论是候选施工路径，必须通过 clean tarball smoke 才能定案。

## 2. 入口和依赖事实

### 2.1 当前入口

- 根 `kaiwu.ts`：平台开发 CLI 路由入口。
- `tooling/workspace/manager/cli.ts`：Workspace/Project 命令解析、dispatch、JSON 结果与退出码。
- `tooling/workspace/manager/project.ts`：create/init/copy/template catalog 用例。
- `tooling/workspace/manager/workspace.ts`：Workspace Manifest、本地 overlay、成员管理和状态用例。

根 `package.json`：
- `private: true`，包名 `kaiwu`，当前不是可发布 CLI 包。
- `type: module`。
- `engines.node >=22.18`。
- `typescript@7.1.2`、`ajv@8.17.1`、`ajv-formats@3.0.1`、`json-schema-to-ts@3.1.1` 均在 devDependencies。
- 没有现成 bundler/build script；当前测试和类型检查直接在源码树运行。
- `tsconfig.json` 使用 `module/moduleResolution: NodeNext`、`allowImportingTsExtensions`、`rewriteRelativeImportExtensions`、`erasableSyntaxOnly`，但当前 `noEmit: true`。

### 2.2 直接依赖清单

| 调用方 | 当前直接依赖 | 独立分发影响 |
|---|---|---|
| `manager/project.ts` | `platform/tools/create-product.ts` | 项目用例与平台生成器路径绑定 |
| `manager/project.ts` | `project-model/src/index.ts`、`identity.ts` | 依赖平台源码契约 |
| `manager/workspace.ts` | `project-model/src/index.ts`、`identity.ts`、`types/index.ts` | 依赖平台源码契约与类型目录 |
| `manager/paths.ts` | 通过 `import.meta.url` 推导仓库根；`KAIWU_PLATFORM_ROOT` 覆盖 | 默认资源/安全边界是源码 checkout |
| `platform/tools/create-product.ts` | 相对 `templates/`、`templates/standalone/assets/project-gate` 解析资源 | 不能原样作为已发布 CLI 的模板提供器 |
| `project-model/src/validate.ts` | JSON Schema import attributes、`ajv`、shared AJV factory | AJV 必须成为包运行时依赖或被安全地 bundle |
| `project-model/src/workspace-manifest.ts` | JSON Schema、AJV、location path | 同上 |
| `project-model/src/load.ts` | Node fs/path + parse + validate | 当前 loader 是 Node 宿主实现 |
| `project-model/src/workspace-resolver.ts` | Node fs/path + 多个 project-model 模块 | 若 CLI 不需要此能力，不应因 barrel 导出而整包引入 |

### 2.3 当前架构中已经存在的正确边界

- `create-product.ts` 文件头明确生成器只在生成时运行，生成项目不依赖它。
- `manager/cli.ts` 已把人类和 Agent 的命令入口统一，支持机器接口。
- `paths.ts` 已有平台仓库内拒绝、realpath/路径 containment 等安全逻辑。
- 模板唯一事实源仍是根 `templates/`；不能手工维护第二份模板。
- `kaiwu.project.json` 和 `kaiwu.workspace.json` 的契约仍由公开 Project Model 定义，不能在 CLI 内复制一套 schema/validator。

## 3. 传递依赖和运行时依赖判断

### 3.1 Project Model 不应被误判为“纯 TypeScript、零运行时依赖”

当前 `project-model/src/index.ts` 是聚合入口，导出纯数据/分析能力，也导出文件系统 loader、workspace resolver、AJV 校验器和 JSON Schema 资源。

因此 CLI 如果继续从 barrel import，实际依赖面比单个用例需要的更大。应先画出实际 import closure，再决定是否：

- 从公开子路径按需导入；
- 将 Project Model 构建为独立内部包；
- 或将所需源码纳入 CLI 的单一 TypeScript 编译图。

不得为了 CLI 自包含而复制/改写 Project Model 的验证规则。

### 3.2 AJV

根仓库当前把 `ajv` 和 `ajv-formats` 放在 devDependencies。若发布包在运行时执行 Project/Workspace Manifest 校验，则 AJV 必须进入发布包的 production dependency closure，或在构建时被完整 bundle。不能仅因 monorepo 本地 `node_modules` 中可用，就认定 npm consumer 能运行。

### 3.3 Node 运行时边界

当前管理器使用 `node:fs`、`node:path`、`node:crypto`、`node:child_process`、`node:url`。这是本地 CLI 的合理宿主依赖，不代表生成项目必须使用 Node，也不需要本轮把文件系统/Git 伪抽象成可在浏览器执行的 Port。

Node >=22.18 是仓库当前声明，不等于已验证的 CLI 最低运行版本。独立包需要单独验证 Node 支持矩阵，且不能高于实际使用 API/语法的要求。

## 4. 构建策略评估

### 方案 A：TypeScript 编译输出 + 显式资源复制（首选验证项）

利用现有 `tsc` 和 `rewriteRelativeImportExtensions`，编译 CLI 所需的 TS 源码闭包到包内 ESM 目录；复制必需 JSON Schema、模板和 gate 资产；发布包声明实际 runtime dependencies。

优点：
- 不增加 bundler 依赖。
- 保留清晰模块边界和源码归属。
- 易于对照 import graph 和排查产物。
- 符合当前 TypeScript-first / ESM 方向。

风险：
- 需要明确 `rootDir/outDir`、JSON Schema 资源复制、包内相对路径和 exports/bin。
- 若直接编译整个平台源码闭包，可能把不需要的模块一并带入；必须显式列出 include/entry closure。
- TypeScript 编译器不负责任意静态资源复制，需独立构建脚本并验证 packlist。

### 方案 B：esbuild/tsup 等 bundler

只有当方案 A 无法在可接受的包结构/资源定位下实现，或实际传递依赖证明 bundling 能显著降低发布风险时再采用。

新增 bundler 必须是 devDependency，锁版本，验证 license/平台支持/可重复构建；不能以“业界常见”为唯一理由。

### 方案 C：发布整个 monorepo 子树

不推荐。把 `platform/` 或大量 `tooling/` 源码一并发布，会把内部路径结构变成用户可见 API，扩大供应链和维护面，也没有真正解决源码归属与资源来源问题。

**当前裁决：先验证 A；B 作为有证据的备选；拒绝 C。** 这不是最终构建裁决，最终必须以包体积、资源完整性、依赖 closure 和 clean consumer smoke 为准。

## 5. 必须先处理的架构边界

### 5.1 不复制 create-product 业务实现

`manager/project.ts` 不应继续直接 import 平台工具入口。应把“创建项目”所需的业务用例收敛到一个共享应用层，平台开发入口与发布 CLI 分别装配不同的模板/契约资源适配器。

不得同时保留两套 create/init/copy 规则。

### 5.2 模板资源单一事实源

- 开发模式从仓库 `templates/` 读取。
- 发布模式从 CLI 包内生成的资源目录读取。
- 资源由构建脚本从唯一源复制。
- 构建校验源/产物模板 ID、版本、文件清单和内容摘要一致。
- 发布 CLI 不通过 cwd、仓库根推断或环境变量猜测模板目录。

### 5.3 Project Model 契约唯一事实源

发布构建只能消费 `platform/public/contracts/project-model` 的权威实现/Schema，不允许 CLI 自己重写验证逻辑。若抽成包，需有清晰的公开入口和版本策略；若纳入编译图，需确保其仍是同一源码，不产生复制分叉。

### 5.4 平台开发安全边界与发布包资源定位分离

`resolvePlatformRepoRoot()` 的用途是开发态定位平台仓库、拒绝把独立项目创建进平台源码仓库。发布 CLI 不应以包安装目录冒充平台仓库，也不应因缺少 `package.json + templates/` 就把任意目录判成平台根。

建议把以下概念拆开：
- `PlatformCheckoutIdentity`：仅开发态 adapter 提供，负责识别真实平台仓库根。
- `TemplateSource`：开发态读取仓库模板；发布态读取包内模板。
- `ProjectContract`：从唯一契约源码/构建产物提供校验、解析和 UUIDv7。
- 用户目标目录安全校验：继续在共享用例层执行，不依赖模板安装路径。

## 6. 推荐的最小施工顺序

| 子任务 | 文件/边界 | 具体交付 | 验收 |
|---|---|---|---|
| W8-A1 | `manager/project.ts`、`manager/workspace.ts`、`create-product.ts`、Project Model | 形成机器可读的静态 import closure 与 runtime dependency 清单 | 每个包入口的传递依赖有来源、用途、运行时归属 |
| W8-A2 | `manager/project.ts` + 新增 ports | 将模板目录、项目生成器和 Project Model 的直接调用改为显式注入；不改变命令行为 | 现有 manager/CLI 测试通过，平台 adapter 使用仓库唯一模板源 |
| W8-A3 | 平台开发 adapter | 根 `kaiwu.ts` 继续工作，但调用同一应用用例 | 平台入口与现有 JSON/错误码一致 |
| W8-A4 | CLI package build config | 先用 `tsc` 编译最小依赖闭包并复制 Schema/模板 | 无仓库绝对路径/相对越界 import |
| W8-A5 | package metadata/bin | 增加独立包元数据与生产依赖 closure | `npm pack --dry-run` 清单白名单通过 |
| W8-A6 | clean consumer smoke | 临时目录安装 tarball，离开 checkout 完成 workspace/project 操作 | 删除/改名源码 checkout 后 CLI 仍能工作 |

W8-A1/A2 不得与 T1 对 `create-product.ts` 的修改冲突。T1 当前已有规范认领分支，涉及共享生成器的任何改动必须先从最新 T1 分支核对，不得直接覆盖或 cherry-pick 未集成变更。W8 的写入者应限定在 `tooling/workspace/manager/**` 新增 adapter/port 与 `tooling/cli-package/**`；共享 `create-product.ts` 由 T1 单写者控制。

## 7. 当前阻断与明确未完成项

- [ ] 尚无独立 CLI package `package.json`。
- [ ] 尚无 `bin` 入口。
- [ ] 尚无 CLI ESM build 输出。
- [ ] 尚无包内模板/Schema 资源生成。
- [ ] AJV 尚未定义为 CLI 的生产依赖。
- [ ] 尚无真实 `npm pack` tarball consumer smoke。
- [ ] 尚未验证移除/改名平台源码 checkout 后 CLI 可继续工作。
- [ ] 尚未验证生成项目不依赖 CLI 安装目录。
- [ ] 本轮未运行本地测试、类型检查或构建；GitHub 源码读取只能证明静态代码事实。

## 8. W8-A 完成定义

本轮完成了源码级直接依赖审计、运行时依赖判断、构建路径比较和下一步写范围划分。

W8-A 不代表 W8-A1 的机器生成 import closure 已完成，也不代表 CLI 已具备独立分发能力。下一施工包必须先完成可重复的依赖闭包报告，再进入 Port/Adapter 代码改造。
