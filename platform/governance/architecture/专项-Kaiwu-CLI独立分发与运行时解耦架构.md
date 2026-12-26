# Kaiwu CLI 独立分发与运行时解耦架构（W8）

> 状态：proposed architecture / 主控专项设计稿，待执行 AI 对照源码复核并实施。
> 基线：`main` @ `836c7f5b3b131ca76b9ec7bc4b483c62e9fd69fa`。
> 任务归属：全局建设任务 DAG §8 的 W8（独立 ESM 包、模板/契约内置、Ports/Adapters、脱离平台仓库 smoke）。
> 本文不代表已经发布 npm 包，也不代表当前 CLI 已脱离平台仓库运行。

## 1. 架构裁决

W8 的目标不是把当前 CLI 文件简单复制到一个 npm 包目录，而是建立清晰的**源码归属、应用核心、平台开发入口、发布产物和资源装载边界**。

目标状态：

1. 第一方 CLI 仍以 TypeScript + ESM 为唯一源码体系。
2. CLI 的业务用例和项目/工作区管理核心不依赖 Kaiwu 平台仓库的物理路径。
3. 平台仓库保留开发入口，但开发入口只是调用 CLI 应用核心和平台开发适配器，不再拥有另一份项目创建实现。
4. 发布包自带运行所需的模板、Schema/契约资源和 CLI 入口；安装后不要求用户克隆 Kaiwu 平台仓库。
5. 新建项目得到的源码、Manifest、依赖和 Git 历史均属于项目自身；项目构建、测试、运行不反向依赖 CLI 安装目录或平台仓库。
6. 人类、AI Agent、本地自动化和 CI 使用同一命令语义、参数 Schema、JSON 结果契约和退出码。
7. Node.js 是 CLI 的宿主运行时，不推导为所有生成项目必须使用 Node.js。

不在 W8 范围内：npm 实际发布、收费、自动更新服务、云端 CLI 执行服务、完整 Agent 工具注册平台。发布账号、包名所有权和外部发布属于需单独授权的外部副作用。

## 2. 当前代码事实与阻断耦合

截至基线，工作区管理已有可运行的源码入口和较完整的功能，但尚非可独立分发产品。

### 2.1 已有能力

- 根 `kaiwu.ts` 路由 `workspace` / `project` 命令。
- `tooling/workspace/manager/cli.ts` 提供统一命令解析、`--json`、`--dry-run`、错误 envelope 和退出码。
- `manager/project.ts` 提供 create/init/copy 与模板目录选择。
- `manager/workspace.ts` 提供共享 Manifest + 本地 overlay 的有效工作区视图、成员登记、迁移、状态检查。
- `manager/discovery.ts` 提供有界只读项目发现。
- `manager/paths.ts`、`manager/git.ts` 提供路径与 Git 边界辅助。
- 测试覆盖 CLI、项目创建、工作区成员和隔离行为。

### 2.2 当前阻断独立分发的直接依赖

当前 `tooling/workspace/manager/project.ts` 直接导入：

- `../../../platform/tools/create-product.ts`
- `../../../platform/public/contracts/project-model/src/index.ts`
- `../../../platform/public/contracts/project-model/src/identity.ts`

当前 `manager/workspace.ts` 也直接导入 `platform/public/contracts/project-model/src/*`。

当前 `manager/paths.ts` 通过相对源码位置推导平台仓库根，并以平台仓库中的 `templates/` 作为开发模板源。

因此目前真实情况是：

- `node kaiwu.ts workspace/project ...` 是平台源码 checkout 内的开发入口；
- `node tooling/workspace/manager/cli.ts ...` 仍依赖平台源码；
- `npx @kaiwu/cli` 目前只是目标示例，不是已实现能力；
- 仅增加 `bin` 字段或发布一个指向现有 TS 文件的包，不能解决这些依赖。

## 3. 目标模块结构与依赖方向

建议以现有 `tooling/workspace/manager` 为迁移起点，不复制业务逻辑。具体目录名可在施工时根据仓库包管理方式微调，但职责边界不可合并回平台私有工具。

```text
tooling/
  workspace/
    manager/                 # CLI 应用核心/用例（逐步去除平台路径依赖）
      cli.ts                 # 参数适配与命令 dispatch
      project.ts             # create/init/copy 用例
      workspace.ts           # workspace 管理用例
      discovery.ts
      paths.ts               # 纯路径策略；平台根判断移至 adapter
      git.ts                 # Git Port 的默认适配器或端口实现
      errors.ts
      ports/
        template-source.ts
        project-contract.ts
        filesystem.ts        # 仅在真实需要替换/测试隔离时抽象
        git.ts
    cli-package/             # 发布包构建入口与 package metadata
      package.json
      tsconfig.build.json
      build.ts
      assets/
        templates/           # 从权威 templates/ 构建复制，不手工维护第二份
        schemas/             # 仅打包运行所需契约资源
      src/
        bin.ts
        adapters/
          bundled-template-source.ts
          project-contract.ts
          node-filesystem.ts
          node-git.ts
platform/
  tools/
    kaiwu.ts                 # 平台开发 CLI 路由（可保留根 kaiwu.ts 为兼容入口）
    ...                      # 其他平台专用工具
templates/                   # 唯一权威模板源
platform/public/contracts/   # 契约源码与 Schema 的唯一权威源
```

依赖方向：

```text
Human / Agent / CI
       |
       v
Published bin (ESM)
       |
       v
CLI command adapter ---- JSON result / exit code
       |
       v
Workspace & Project use cases
       |
       +---- ProjectContract Port
       +---- TemplateSource Port
       +---- FileSystem / Path / Git capabilities
       |
       v
Packaged adapters + bundled assets
       |
       v
Independent project directory
```

平台开发模式使用相同 use cases，但装配不同的 adapters：

```text
node kaiwu.ts workspace/project
       |
       v
Platform development adapter
       +---- templates/ (repository canonical source)
       +---- platform/public/contracts/ (repository canonical source)
       +---- platform root guard
       |
       v
same Workspace & Project use cases
```

禁止出现第二份 create/init/copy 业务实现。开发适配器和发布适配器只能替换资源来源与宿主能力，不能改变业务规则。

## 4. Port 契约

### 4.1 TemplateSource

用例只请求模板，不知道模板来自仓库路径还是 npm 包内资源。

建议最小接口：

```ts
export interface TemplateDescriptor {
  readonly kind: string;
  readonly templateId: string;
  readonly templateVersion: string;
  readonly projectKind: string;
}

export interface TemplateSource {
  list(): readonly TemplateDescriptor[];
  resolve(kind: string): Promise<{
    readonly descriptor: TemplateDescriptor;
    readonly root: string;
  }>;
}
```

约束：

- 开发适配器从仓库唯一权威 `templates/` 读取。
- 发布适配器从包内只读资源目录读取。
- 构建时从权威模板生成/复制资源；不允许手工维护第二份模板。
- 打包必须校验每个模板的 ID、版本、文件清单与源目录一致。
- 模板路径解析必须防止路径穿越、符号链接逃逸和包目录之外读取。
- 模板缺失、版本不匹配、资源损坏必须给出稳定错误码。

### 4.2 ProjectContract

用例不直接 import 平台私有路径。该 Port 至少提供：

- UUIDv7 生成；
- 项目 Manifest 的构造/验证；
- 工作区 Manifest 的解析/验证/分析；
- Location 解析（若项目创建或状态命令确实需要）；
- Schema/契约版本识别。

契约实现必须来自 `platform/public/contracts/project-model` 的权威源码和 Schema，不能重新手写一套“兼容实现”。

打包有两种可接受实现，施工前用实际依赖图和构建产物比较后选一：

A. 将公开契约以独立内部包形式构建，CLI 依赖该包的发布产物。

B. 将公开契约源码纳入 CLI 的单一构建图，由 bundler 生成自包含 ESM 产物。

两者都必须做到：唯一源码、明确版本、运行时不访问平台仓库路径、Schema JSON 资源包含在发布产物中、运行时依赖可完整解析。不得把整个 `platform/` 目录复制进 CLI 包。

### 4.3 Host capabilities

- 文件系统、路径、进程、Git 是 Node CLI 的宿主能力；只在 adapter 边界使用。
- 当前 CLI 明确以 Node.js 为支持宿主，不要求本批抽象成浏览器或 Worker 可运行。
- 不要为形式上的 Hexagonal 创建无消费者的接口。只有模板来源、项目契约和确实需要替换/隔离的宿主能力进入 Port。
- 现有安全检查（平台仓库内拒绝、路径 realpath、嵌套 Git、拒绝覆盖）必须保留，并由 adapter 提供必要的根目录身份信息。

## 5. 发布包与构建规则

目标包名暂用占位符 `@kaiwu/cli`，必须先检查 npm 名称可用性、组织归属和发布授权；不得假设名称可用或实际发布。

发布包目标：

- `type: module`
- `bin: { "kaiwu": "./bin/kaiwu.js" }`
- `engines.node` 与项目支持矩阵一致（当前平台仓库要求 Node >=22.18；若改变需单独论证）。
- 发布文件只包含 CLI 运行产物、必需 Schema、模板资源、许可证/NOTICE 和必要元数据。
- 不包含平台治理全量文档、测试 fixture、Git 历史、源码归档、开发密钥或整个平台源码。
- 构建产物为 ESM JavaScript；TypeScript 只作为第一方源码，不要求用户安装 TypeScript 才能运行 CLI。
- `npm pack --dry-run` / packlist 检查必须有自动化测试，防止漏掉模板或误打包私有文件。
- 不允许发布脚本默认执行 `npm publish`；发布必须由独立、明确授权的流程触发。

构建器选择标准：

1. 先检查当前 TS 运行/构建工具链是否已有可复用 bundler。
2. 优先最少新增依赖；若用 esbuild/tsup，作为 devDependency，锁定版本并验证 license、平台支持和可重复构建。
3. 产物必须在干净目录执行，不能依赖 monorepo 的 `node_modules` 或 TS loader。
4. 不能通过保留 `../../../platform` 相对 import 假装完成打包。
5. 包内 JSON Schema 和模板文件必须通过包内相对资源定位，不从当前工作目录或源码 checkout 猜路径。

## 6. 命令和兼容行为

W8 不重新设计命令语义。现有 `workspace` / `project` 命令、`--json`、`--dry-run`、错误码和退出码是兼容基线。

发布后至少支持：

```bash
npx @kaiwu/cli workspace init ~/Kaiwu
npx @kaiwu/cli project create my-app --workspace ~/Kaiwu --template browser-web-app
npx @kaiwu/cli workspace status --workspace ~/Kaiwu --json
```

并支持安装后：

```bash
kaiwu workspace list
kaiwu project create my-app --workspace ~/Kaiwu
```

注意：以上是目标命令，不是当前已发布命令。

- `--json` stdout 只输出一个 `kaiwu.cli-result/1` JSON 对象。
- stderr 承载诊断/日志。
- 不交互；不根据自然语言错误消息分支。
- 写操作支持 `--dry-run`。
- 重复操作和中断恢复遵循既有幂等约定。
- `kaiwu.ts` 是平台仓库开发入口，可保留兼容，但不应成为 npm 包的执行入口。

## 7. 构建、测试与验收矩阵

### 7.1 构建期

1. 从权威 `templates/` 生成包内资源。
2. 从权威 Project Model 契约源码构建/打包。
3. 检查无任何发布产物 import 指向仓库根外的源码绝对路径或 `platform/` 相对路径。
4. 检查包清单只包含白名单文件。
5. 检查构建可重复：同一 commit 两次构建的文件清单与内容摘要一致（时间戳等非确定字段排除）。
6. 检查版本关系：CLI 包版本、模板版本、project-model schema 版本显式记录，不隐式强制同号。

### 7.2 单元/契约测试

- TemplateSource：列举模板、解析每种模板、资源缺失/损坏/未知 kind。
- ProjectContract：UUIDv7、合法/非法 Manifest、工作区 Manifest 和 Schema 资源装载。
- CLI envelope：现有 JSON 结构、错误码和退出码无回归。
- 安全：平台根拒绝、路径穿越、符号链接逃逸、嵌套 Git、拒绝覆盖。
- 资源完整性：打包模板与权威模板的文件清单/摘要一致。
- 包清单：必需文件存在、禁入文件不存在。

### 7.3 必须通过的脱离仓库 Smoke Test

这是 W8 的决定性验收，不得用 monorepo 内运行成功替代。

1. 在干净临时目录执行 `npm pack`，取得真实 tarball。
2. 创建全新的临时 consumer 目录，不在 Kaiwu 仓库内。
3. 安装刚生成的 tarball（不能通过 workspace symlink）。
4. 从任意 cwd 调用 `kaiwu --help`。
5. 初始化工作区。
6. 在工作区中创建项目并生成有效 `kaiwu.project.json`。
7. 用 CLI 检查工作区状态。
8. 断言新项目目录不包含指向 Kaiwu checkout 的绝对路径、符号链接或依赖引用。
9. 删除/重命名 Kaiwu 源码 checkout 后，再次从 consumer 目录运行 CLI 的只读检查，证明无源码仓库依赖。
10. 在生成项目目录单独安装依赖、build/typecheck/test（由所选模板实际支持的命令决定），证明项目不依赖 CLI 包或平台源码目录。

Smoke test 必须记录 Node/npm 版本、tarball SHA256、安装路径、命令、退出码和生成文件清单。

## 8. 施工拆分与依赖

W8 按以下顺序施工，避免一次性大改：

| 子任务 | 内容 | 依赖 | 验收 |
|---|---|---|---|
| W8-A | 当前 import/资源依赖图与构建工具审计 | W5/W7 已合入 | 完整依赖清单、可选构建方案对比 |
| W8-B | TemplateSource / ProjectContract Port 定稿 | W8-A | 接口与单测；不改变 CLI 行为 |
| W8-C | 平台开发 adapters 装配 | W8-B | `node kaiwu.ts workspace/project` 全部既有测试通过 |
| W8-D | 包内资源生成与 ESM 构建 | W8-C | 可重复构建、无仓库路径依赖 |
| W8-E | bin、package metadata、packlist | W8-D | `npm pack --dry-run` 与清单检查 |
| W8-F | clean consumer smoke | W8-E | 脱离仓库完成工作区/项目闭环 |
| W8-G | 文档、CLI 使用说明、CI 门禁 | W8-F | 文档/CI 通过；不执行真实发布 |

允许 W8-A 与对现有测试/消费者的只读审查并行。共享入口、核心用例和 package metadata 必须指定单写者。先完成依赖图，再决定是否抽包；不得先移动整个 manager 目录再寻找依赖。

## 9. 回滚与兼容

- 平台源码开发入口在整个 W8 期间持续可用。
- 新包在通过 clean consumer smoke 前不替代平台开发入口。
- 模板资源从唯一源生成；删除构建输出即可重建，不手工双写。
- 如打包失败，回滚发布入口和 build metadata，不回滚已验证的 workspace/project 业务逻辑。
- 不迁移或重写用户已有项目 Manifest。
- 不改变 `kaiwu.project/1`、`kaiwu.workspace/1` 现有语义。
- 不将 Node CLI 的宿主约束扩散到生成项目的运行时。
- npm 发布和实际安装更新不在本 PR 中执行。

## 10. 本次架构验收重点

主控审查时必须直接核对：

1. 发布包在没有 Kaiwu 仓库的机器/目录能否独立运行。
2. 项目创建和工作区管理是否仍有单一业务实现。
3. 是否有任何发布路径读取平台 checkout、当前工作目录或开发机绝对路径。
4. 模板与契约是否保持唯一事实源。
5. Node/TypeScript/ESM 的边界是否正确。
6. 项目生成后是否独立于 CLI、平台仓库和发布包。
7. JSON、错误码、退出码、安全和幂等行为是否保持。
8. 所有结论是否有 clean tarball 的真实执行证据。

**完成定义：** 只有 W8-F clean consumer smoke 全部通过、CI 验证当前 PR head、主控独立架构验收完成，W8 才能标记 accepted。创建 package.json、出现 `bin` 字段、`npm pack` 成功或 monorepo 内测试通过，都不等于 W8 完成。
