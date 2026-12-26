# 专项：Kaiwu 工作区与独立项目管理架构

> 状态：accepted（本专项设计与施工基线，2026-12-27）
> 范围：平台仓库、用户工作区、独立项目、CLI 分发与运行、AI Agent 执行环境、Git 仓库边界。
> 事实来源：本专项涉及的共享契约仍以 `kaiwu.project/1`、`kaiwu.workspace/1` 的 Schema 与源码为唯一权威；本文解释边界、决策和算法。实现进度与验收证据见 §14、§15 与[全局建设任务 DAG](../workflows/全局建设任务DAG.md)。

## 1. 结论摘要

1. **平台仓库、工作区、项目是三个不同对象**：平台仓库承载 Kaiwu 自身源码、契约、模板和 CLI；工作区是用户本地组织项目的协作边界；项目是拥有独立根目录、Manifest、源码、依赖、构建、测试、配置、Git 仓库和生命周期的自治主体。
2. **不强制把项目放进平台仓库**。推荐默认是“平台仓库与用户工作区同级”（模式 B）；工作区默认把项目放在 `<workspace>/projects/<name>`，但项目也可以位于工作区根目录之外，或分属多个工作区。
3. **不破坏已接受的 S03 契约**：`kaiwu.workspace/1` 的成员路径必须位于工作区根目录内、`members` 至少一项、`kaiwu.project.json` 所在目录即项目根，这些规则保持不变。工作区外项目、非 Kaiwu 仓库和本机 checkout 差异由新的**机器本地层** `kaiwu.workspace-local/1` 承载，不写进可提交的共享 Manifest。
4. **CLI 是统一操作入口而不是平台业务逻辑容器**：开发期通过 `node kaiwu.ts workspace|project ...` 调用，核心在 `tooling/workspace/manager/`；所有命令支持 `--json`、`--dry-run`、稳定错误码和明确退出码。正式分发设计为独立可安装 ESM 包，运行时不依赖平台源码目录；本轮只交付源码入口与可验证核心，未发布 npm 包。
5. **项目创建即生成正式 Manifest**：生成器为每个新项目写入 `kaiwu.project.json`（UUIDv7、位置声明、语言策略、可选 `workspaceRef`），并在工作区场景登记成员；项目默认初始化独立 Git 仓库，拒绝覆盖已有目录、拒绝平台仓库内创建、拒绝未授权的嵌套 Git 仓库。
6. **本轮已施工**：UUIDv7 生成器、生成器 Manifest 输出、工作区本地层与有效工作区模型、统一 CLI（init/add/remove/relocate/list/status/discover、project create/init/copy/templates）、路径与 Git 安全规则、自动化测试、全局任务 DAG。

## 2. 现状审计

审计基线：`main`（`ed826c5a`，2026-12-27）与开放 PR #51（`implementation/phase1-step5-pra-2026-12-26`，尚未合入 `main`）。审计只承认源码、契约、测试与 Git 历史，不根据目录名推断能力。

| # | 问题 | 事实 | 证据 | 缺口/结论 |
|---|---|---|---|---|
| 1 | 是否存在 `projects/` 或类似结构 | `main` 根目录没有 `projects/`；历史上曾把项目放在平台仓库内，提交 `afdd9863` 将 9 个参考/演示项目拆为独立仓库 | `git log --all -- projects`；`AGENTS.md` §不可默认偏离；`platform/AGENTS.md` 平台边界 | 平台仓库内不再承载正式项目；不得重新把 `projects/` 当作默认项目容器 |
| 2 | `projects/` 原职责 | 历史上是平台内参考/演示/迁移样板；现由 `tooling/workspace/` 登记外部独立 checkout | `platform/governance/standards/独立产品脚手架与工作区接入设计.md` §1 | 旧 `projects/` 语义已退役；当前缺的是用户工作区，而不是恢复旧目录 |
| 3 | 平台仓库与用户项目是否混用 | 生成器拒绝输出到平台仓库内（含符号链接逃逸）；`kaiwu-core` 创建入口也拒绝平台仓库内；`tooling/workspace/workspace.config.json` 被 `.gitignore` 忽略 | `platform/tools/create-product.ts` 路径校验；`.gitignore`；`tooling/workspace/workspace.ts` | 边界基本成立，但缺少统一 CLI 和项目 Manifest 生成，用户仍可能手动把项目放进平台仓库 |
| 4 | Manifest 如何定义项目根 | `kaiwu.project/1` 不声明绝对 root；`loadProjectManifest(projectRoot)` 只读 `<projectRoot>/kaiwu.project.json`，root 由文件实际所在目录确定；`workspaceRef` 只是主工作区提示 | `platform/public/contracts/project-model/src/load.ts`；S03/S04 详细设计 §20.2 | 契约清晰；`project-inspect` 等消费者只能显式接收根路径，不能从父目录猜 |
| 5 | `project-inspect` 等如何识别项目 | `project-inspect`（PR #51，未合入 `main`）默认巡检当前目录或显式传入的项目根；不扫描父目录、不读旧 `project.config.json`、不执行 Manifest 命令。`main` 上尚不存在该工具 | PR #51 提交 `7b010db1`；`platform/tools/project-inspect.ts`（PR #51） | 只读巡检不是项目发现器；缺有界发现算法与工作区成员解析 |
| 6 | 是否已有 CLI/命令入口/脚手架 | 有根 `kaiwu.ts`、`create-product.ts`、`tooling/workspace/workspace.ts`（开发工作区助手）、PR #51 的 `project-inspect.ts`；没有统一的 `workspace` / `project` 管理命令 | `kaiwu.ts`；`platform/tools/create-product.ts`；`tooling/workspace/workspace.ts` | 入口分散、帮助与输出契约不统一；没有 `workspace init/add/remove`、`project init/copy` |
| 7 | CLI 是否依赖平台源码 | 根 `kaiwu.ts` 直接导入平台 TS 源码；`create-product.ts` 从平台仓库 `templates/` 读取模板与 `assets/project-gate`；没有 `bin`/npm 包/独立 ESM 产物 | `kaiwu.ts` 顶部导入；`create-product.ts` 的 `repoRoot`/`templateProfilesRoot` | 平台开发者可用，普通用户必须克隆平台仓库；分发方案见 §6 |
| 8 | 当前创建、初始化、复制、模板机制 | `createProduct` 支持 8 个 profile（`node-service`、`static-site`、`browser-web-app`、`cloudflare-worker`、`full-stack-web-app`、`cli`、`library`、`custom`），支持 `--dry-run`、`--git-init`，拒绝已存在目录和平台仓库内路径；**不生成 `kaiwu.project.json`**；没有就地初始化、复制项目、纳入工作区 | `platform/tools/create-product.ts`；`templates/` | 创建产物不是正式 S03 项目；缺生命周期操作；本轮已补 Manifest 生成与 `init/copy` |
| 9 | Git 仓库边界如何识别 | 生成器仅可选 `git init`；`tooling/workspace` 只显示分支/脏状态；没有检查项目根是否等于 Git worktree 根；没有嵌套仓库拒绝规则 | `create-product.ts` `--git-init`；`tooling/workspace/workspace.ts` `gitInfo` | 缺 Git 隔离契约；本轮新增创建前嵌套检查、状态检测、复制时排除 `.git` |
| 10 | 工作区、项目集合与独立项目是否有正式契约 | 有两套互不关联的契约：S03 `kaiwu.workspace/1`（共享成员 Manifest，成员必须位于 root 内、`members` 至少一项）与本地 `kaiwu.workspace-config/1`（`tooling/workspace`，只登记 `platform|product` 仓库路径与启动命令，无 workspaceId/projectId 关联）。**没有**工作区外项目、非 Kaiwu 仓库、多个工作区、本地 overlay 的正式契约 | `platform/public/contracts/project-model/schemas/workspace.schema.json`；`tooling/workspace/workspace.config.schema.json` | 两套契约之间没有桥；工作区外项目无法进入 S03 成员关系；本轮新增 `kaiwu.workspace-local/1` 作为机器本地层并保持 S03 不变 |

审计结论：目录名称不能证明已有工作区能力。当前真正具备的是“独立项目生成 + 共享工作区成员解析 + 本地仓库路径登记”三块分散能力，缺统一概念、统一创建体验、项目发现、本地外部成员层、Git 边界规则和 Agent 可用的稳定接口。

## 3. 核心概念模型

### 3.1 Platform Repository（平台仓库）

Kaiwu 自己的源码仓库，负责：

- 平台核心代码、公共契约（Schema、类型、校验器、解析器）；
- CLI 实现与分发产物定义；
- 模板、脚手架、适配器；
- 平台开发工具、测试、CI 与治理。

平台仓库**不是**用户项目工作区，也不默认承载用户项目。平台仓库可以作为工作区中的一个外部 `repository` 成员被登记，但不因此成为项目运行时依赖。

### 3.2 Workspace（工作区）

用户在本地组织和管理项目的工作空间。一个工作区可以管理多个独立项目；可以同时包含工作区内项目、工作区外项目、平台仓库和其他非 Kaiwu 仓库；支持多个工作区（各自拥有根目录与 `workspaceId`）。

工作区不是 Product、不是部署单元、不是发布单元、不是共享运行时，也不拥有项目源码。

### 3.3 Project（项目）

一个独立、自治的软件项目，原则上拥有：

- 自己的项目根目录（`kaiwu.project.json` 所在目录）；
- 自己的 `kaiwu.project.json`（`kaiwu.project/1`，稳定 `projectId` UUIDv7）；
- 自己的源码、依赖、构建、测试、配置；
- 自己的 Git 仓库或明确的版本管理策略；
- 自己的部署与运行生命周期。

多个项目放在同一个父目录下，不构成一个项目；也不因共享工作区而共享秘密、数据或构建状态。

### 3.4 关系与唯一事实源

```text
Platform Repository (kaiwu)
  ├─ public contracts: kaiwu.project/1, kaiwu.workspace/1
  ├─ templates + generator + CLI
  └─ tooling/workspace/manager (development entry)

Workspace (workspaceId, name, root)
  ├─ kaiwu.workspace.json            ← 共享、可提交的成员关系（仅 root 内项目/Package）
  ├─ .kaiwu/workspace.local.json     ← 机器本地层（root 外项目、非 Kaiwu 仓库；不提交）
  └─ projects/                       ← 默认项目集合目录（不是 Git 边界）
       ├─ app-a/  (kaiwu.project.json, .git, ...)
       └─ app-b/  (kaiwu.project.json, .git, ...)

Workspace 外部（任意路径）
  ├─ /abs/app-c/ (kaiwu.project.json, .git, ...)   → 本地层 externalMembers
  └─ /abs/kaiwu/ (平台仓库或非 Kaiwu 仓库)          → 本地层 repository 成员
```

| 事实 | 唯一 owner |
|---|---|
| 项目身份、名称、种类、位置声明、命令声明 | 项目根 `kaiwu.project.json` |
| 共享工作区成员关系（root 内） | 工作区根 `kaiwu.workspace.json` |
| 本机外部成员/非 Kaiwu 仓库登记 | `<workspace>/.kaiwu/workspace.local.json` |
| 项目当前位于哪个路径 | 文件系统 + 工作区成员 path（可经 `workspace relocate` 更新） |
| Git 仓库边界 | 各项目自己的 `.git` / Git worktree 根 |
| 项目运行时 | 项目自身；不得依赖平台仓库路径 |

## 4. 目录组织模型

### 4.1 四种模式评估

| 模式 | 描述 | 优点 | 问题 | 结论 |
|---|---|---|---|---|
| A | 平台仓库内包含 `projects/` | 单仓库打开方便 | 平台与产品 Git/依赖/发布边界混在一起；平台仓库权限污染项目；历史已退役 | 不推荐为默认；仅允许作为外部验证/参考布局，且不得成为正式产品 |
| B | 平台仓库与 `projects/` 作为同级目录 | 平台与项目天然分离；工作区可独立备份/迁移 | 需要工作区根与共享 Manifest | **推荐默认**（平台仓库与用户工作区同级，工作区内默认 `projects/`） |
| C | 项目位于任意路径，多个项目不必属于同一物理父目录 | 最大灵活性；可纳入已有仓库 | 纯共享 Manifest 无法表达 root 外成员（S03 要求成员在 root 内） | 通过机器本地层支持，不改变 S03 |
| D | 多个工作区，各自管理不同项目集合 | 工作/个人/客户项目隔离；可分别备份 | 需要避免嵌套工作区和跨工作区同名混淆 | 支持；多个工作区根目录并列，禁止嵌套初始化 |

### 4.2 推荐默认方案（B+）

```text
~/src/kaiwu/                  # 平台仓库（可放在任意位置，不要求叫这个名字）
~/Kaiwu/                      # 默认用户工作区根（与平台仓库同级）
  ├─ .kaiwu/workspace.local.json
  ├─ kaiwu.workspace.json     # 首个 root 内项目加入后生成
  ├─ projects/
  │   ├─ my-shop/
  │   └─ my-blog/
  └─ README.md                # 可选，用户自行维护
~/apps/legacy-tool/           # 任意位置的项目 → 本地层 externalMembers
```

初始化命令：

```bash
node kaiwu.ts workspace init ~/Kaiwu --name "My Workspace"
cd ~/Kaiwu
node kaiwu.ts project create my-shop --title "My Shop" --template browser-web-app
node kaiwu.ts project create my-blog --path ~/apps/my-blog --title "My Blog"   # 工作区外，自动登记为 external
```

### 4.3 关键边界规则

- **项目集合目录 vs Git 仓库**：`projects/` 只是默认集合目录，不是项目、不是 Git 仓库、不产生依赖。每个项目目录拥有自己的 `.git`；工作区根是否初始化 Git 由用户决定，推荐工作区根不初始化 Git，只管理 Manifest。
- **嵌套 Git 仓库**：项目创建默认拒绝落在另一个 Git worktree 内（`NESTED_GIT_REPOSITORY`，退出码 3），除非目标是所选工作区根（工作区自身是 Git 仓库时）或显式 `--allow-nested-git`。`workspace status` 对项目成员检测 `git rev-parse --show-toplevel` 是否等于成员根：不等于则 `MEMBER_NESTED_GIT_REPOSITORY` 错误。
- **项目发现**：发现是显式、只读、有界的扫描（§9），不会自动登记成员；成员关系永远由 `kaiwu.workspace.json` 或本地层显式声明。
- **符号链接**：共享 Manifest 成员路径词法必须在 root 内，解析后 realpath 也必须在 root 内；发现默认跳过符号链接；复制项目跳过符号链接；外部成员保存解析后的真实路径。
- **路径规范化**：Manifest 与本地层相对路径使用 POSIX `/`；跨盘符/绝对路径在本地层允许；比较时使用 `path.resolve` 后词法包含判断，Windows 下大小写折叠。
- **跨平台**：路径处理全部经 `node:path`；不把 `/` 硬编码为平台分隔符；不依赖 shell 解释参数。
- **重名项目**：项目身份由 `projectId` 决定，不依赖目录名或 slug；同一工作区内 `memberId` 唯一、`projectId` 唯一、真实路径唯一；不同工作区可登记同名项目。
- **项目移动/重命名**：移动磁盘目录不改变 `projectId`；`workspace status` 报 `MEMBER_PATH_MISSING`；`workspace relocate <memberId> <newPath>` 校验 `projectId` 一致后更新路径，必要时在共享 Manifest 与本地层之间迁移成员。
- **项目嵌套**：发现算法遇到 `kaiwu.project.json` 即停止下降，不把项目内部目录误识别为另一个项目；嵌套项目只能作为显式根单独登记。
- **权限与安全边界**：项目/工作区操作只写自己拥有的文件；不删除项目目录；不修改远端、不提交、不推送；不把项目秘密写入工作区 Manifest；共享 Manifest 与本地层不保存凭证。

## 5. 契约设计

### 5.1 保持不变的项目契约

- `kaiwu.project/1` 字段不变；项目根由 `kaiwu.project.json` 实际所在目录确定；不允许声明绝对 root。
- `projectId` 为 UUIDv7，离线生成，创建后不可变；改名、移动、换仓库不改变 ID。
- `workspaceRef` 仍是可选 primary workspace hint，不是成员清单；成员关系以工作区 Manifest / 本地层为准。
- `loadProjectManifest` 不扫描目录、不执行命令、不读环境变量。

### 5.2 保持不变的共享工作区契约

`kaiwu.workspace/1`（`kaiwu.workspace.json`）保持：

- `members` 至少 1 项，成员 `path` 必须位于 Workspace root 内；
- 只表达 root 内的 Project / Engineering Package 成员；
- 不复制项目模块图、命令、Profile、能力引用；
- 不读取 Git checkout 状态。

因此：**当工作区没有任何 root 内成员时，不生成 `kaiwu.workspace.json`**，工作区由本地层描述文件存在来识别；首个 root 内成员加入时生成共享 Manifest；最后一个 root 内成员移除时删除空的共享 Manifest（本地层保留，工作区仍存在）。

### 5.3 新增机器本地层 `kaiwu.workspace-local/1`

位置：`<workspace>/.kaiwu/workspace.local.json`（不提交，不进入 S03 共享契约）。

```json
{
  "schema": "kaiwu.workspace-local/1",
  "workspaceId": "<workspace-uuidv7>",
  "name": "My Workspace",
  "externalMembers": [
    {
      "memberId": "legacy-tool",
      "kind": "project",
      "projectId": "<project-uuidv7>",
      "path": "../../apps/legacy-tool"
    },
    {
      "memberId": "kaiwu-platform",
      "kind": "repository",
      "path": "../../src/kaiwu"
    }
  ]
}
```

示例中的 `<workspace-uuidv7>` 与 `<project-uuidv7>` 是占位符，实际写入值必须是 UUIDv7。

语义：

- `workspaceId` 与 `kaiwu.workspace.json` 必须一致，否则 `WORKSPACE_IDENTITY_MISMATCH`。
- `externalMembers` 的路径必须解析到工作区根目录之外，否则 `WORKSPACE_EXTERNAL_MEMBER_INSIDE_ROOT`。
- `kind: "project"` 必须声明 `projectId`，且路径下必须有有效 `kaiwu.project.json`、`projectId` 一致。
- `kind: "repository"` 不要求项目 Manifest，用于平台仓库或非 Kaiwu 仓库；不能声明 `projectId`。
- 该文件是机器本地事实，不含秘密；共享 Manifest 仍是 S03 成员关系的唯一权威，本地层只是把“工作区外成员”纳入同一有效工作区视图。

有效工作区视图：

```text
EffectiveWorkspace = SharedManifest(root 内成员) ∪ LocalDescriptor(root 外成员)
约束：memberId 全局唯一；projectId 唯一；真实路径唯一；外部成员不在 root 内
```

### 5.4 生成器写入的项目 Manifest

`createProduct` / `project create` / `project init` / `project copy` 生成的 `kaiwu.project.json`：

- `schema`: `kaiwu.project/1`；
- `projectId`: 新 UUIDv7（复制项目也生成新 ID）；
- `name`: 标题；`kind`: 由模板 profile 映射（`service` / `application` / `cli` / `library` / `other`）；
- `description`: 说明由 Kaiwu 生成；
- 可选 `workspaceRef`: 工作区创建/登记时写入；
- `locations`: 按模板实际布局声明（standalone：`frontend`/`backend`/`contracts`/`tests`；profile：`src`/`tests`），只声明真实存在的目录；
- `sourcePolicy`: TypeScript + ESM，只映射 `kind=source` 的 Location；
- `modules`、`packages`、`commands`、`profileRefs` 等先为空数组，由后续项目开发或 Profile 接入逐步补充；不伪造未验证的命令。

### 5.5 与 `kaiwu.workspace-config/1` 的关系

`tooling/workspace/workspace.config.json` 是既有开发者便利配置（`platform|product` 仓库路径 + 启动命令），本轮**不删除、不改写、不强制迁移**。新本地层 `kaiwu.workspace-local/1` 是产品/用户工作区语义，两者可并存；未来如需统一，由单独 WP 提供显式转换，不在本轮做隐式双写。

## 6. CLI 分发与运行方式

| 问题 | 决策 |
|---|---|
| 1. 普通用户是否需要克隆整个平台仓库 | 不需要。开发期当前入口需要仓库；正式分发目标为独立 npm 包 `@kaiwu/cli`（包名占位，发布前需确认 registry/scope），用户通过 `npx @kaiwu/cli` 或全局安装使用 |
| 2. CLI 是否应作为独立可安装工具 | 是。第一方 CLI 以 TypeScript 源码维护，发布 ESM 产物；`bin` 指向构建后的入口；运行时不读取平台仓库源码路径 |
| 3. 是否支持 npx 等临时调用 | 支持。`npx @kaiwu/cli project create my-app` 等；离线环境使用已安装缓存或全局安装 |
| 4. 平台开发者如何从源码运行 | `node kaiwu.ts workspace ...` / `node kaiwu.ts project ...`，或直接 `node tooling/workspace/manager/cli.ts ...`；不额外要求构建 |
| 5. CLI 如何获取模板、契约和平台能力 | 生成时由 `TemplateSource` 提供模板：开发期读平台 `templates/`；发布包内置构建时快照的模板、Schema 与校验器，不运行时下载平台源码；模板来源与版本记录在生成结果与 `project.config.json` |
| 6. CLI 版本与 Manifest 版本兼容 | CLI 使用 semver；Manifest 使用独立 `schema` 版本。CLI 声明支持的 schema 主版本集合；遇到未知 `kaiwu.project/2` 等必须失败并提示升级 CLI（`UNSUPPORTED_MANIFEST_SCHEMA`），不静默猜测；不自动迁移用户项目 Manifest |
| 7. 离线环境如何创建和操作项目 | 项目创建/工作区管理不需要网络；模板与契约随 CLI 打包；`git init` 只做本地操作；不创建远端、不下载依赖、不访问 registry |
| 8. AI Agent 如何稳定调用 CLI | 固定 argv、非交互、`--json` 单一 JSON 对象、稳定错误码/退出码、`--dry-run` 预览、幂等语义；Agent 不解析人类提示文字 |
| 9. GitHub Actions 与本地 CLI 如何共享操作契约 | Actions 调用同一个 CLI 包/入口和同一参数、JSON 结果与错误码；CI 不复制业务逻辑；生成结果与退出码作为唯一判断依据 |
| 10. 如何避免运行时依赖平台源码 | 发布包内置运行所需模块（契约校验器、模板、Schema）并禁止 `../../platform` 相对路径；构建后做“脱离平台仓库”的 smoke test；开发入口与发布入口共享核心函数 |

补充：

- **TypeScript-first / ESM-first**：源码为 TypeScript + ESM；`package.json` `"type": "module"`；不新增手写 JS/MJS。
- **运行时中立**：当前实现的文件系统/Git 适配器位于 Node CLI 层；核心操作返回数据与稳定错误，不依赖终端提示。将文件系统、Git、模板源抽成 Port 并以 Node Adapter 实现，是发布打包 WP 的前置工作；不得把 CLI 绑定到某个部署平台。
- **版本与产物**：当前分支未生成 `dist/`、未发布 npm 包；发布打包属于 DAG 中 `W8`，状态为 `proposed`，不得把本文设计描述为已发布能力。

## 7. CLI 命令与参数设计

开发入口：

```bash
node kaiwu.ts workspace <sub> [...]
node kaiwu.ts project <sub> [...]
# 等价直接入口
node tooling/workspace/manager/cli.ts <workspace|project> <sub> [...]
```

### 7.1 命令表

| 命令 | 位置参数 | 选项 | 行为 | 幂等/预览 |
|---|---|---|---|---|
| `workspace init [dir]` | 目标目录，默认当前目录 | `--name <name>` `--dry-run` | 在不存在或为空的目录初始化工作区：`.kaiwu/workspace.local.json`、`projects/`；拒绝已有工作区、非空目录、嵌套工作区 | `--dry-run` 只返回计划；已存在返回冲突 3 |
| `workspace add <projectPath>` | 项目或仓库路径 | `--workspace <root>` `--id <memberId>` `--as project|repository` `--relocate` `--description <text>` | root 内项目写入共享 Manifest；root 外项目/仓库写入本地层；校验 Manifest、路径、memberId、projectId、Git 边界 | 同一项目同一路径重复 add 返回 `changed:false`；不同路径需 `--relocate` 或 `relocate` |
| `workspace remove <memberId>` | 成员 ID | `--workspace <root>` | 仅移除登记；不删除磁盘文件；必要时删除空的共享 Manifest | 成员不存在返回成功 `removed:false` |
| `workspace relocate <memberId> <newPath>` | 成员 ID、新路径 | `--workspace <root>` | 项目移动/重命名后恢复识别；校验新路径 `projectId` 与成员一致；跨 root 边界自动迁移共享/本地层 | 新路径未变化返回 `changed:false` |
| `workspace list` | 无 | `--workspace <root>` | 列出有效工作区成员（共享 + 外部）与存在性 | 只读 |
| `workspace status` | 无 | `--workspace <root>` | 校验路径、Manifest、projectId、Package、Git 独立边界；有 error 退出 1 | 只读 |
| `workspace discover [root]` | 扫描根，默认当前目录 | `--depth <0-64>` `--follow-symlinks` | 有界只读扫描 `kaiwu.project.json` 候选；不自动登记 | 只读 |
| `project create <name>` | 项目 slug（2–40 位 kebab-case） | `--path <dir>` `--title <标题>` `--template <kind>` `--workspace <root>` `--no-git` `--allow-nested-git` `--dry-run` | 创建独立项目并生成 Manifest；`--workspace` 同时登记；未给 `--path` 时默认 `<cwd>/<name>`（当前目录是工作区根或指定 `--workspace` 时为 `<workspace>/projects/<name>`） | `--dry-run` 只列计划；目录已存在冲突 3 |
| `project init [dir]` | 目标目录，默认当前目录 | `--name <slug>` `--title <标题>` `--template <kind>` `--workspace <root>` `--no-git` `--allow-nested-git` `--dry-run` | 在已有空目录（允许仅含 `.git`）就地生成项目；不覆盖任何已有文件 | 非空冲突 3；已有 Manifest 冲突 3 |
| `project copy <source> <name>` | 源项目根、新项目 slug | `--path <dir>` `--title <标题>` `--workspace <root>` `--no-git` `--allow-nested-git` `--dry-run` | 复制已有项目为新独立项目：新 `projectId`、不复制 `.git`/依赖/构建产物/秘密/符号链接、初始化新 Git、更新 Manifest 与辅助元数据 | 目标已存在冲突 3；源不被修改 |
| `project templates` | 无 | 无 | 列出模板 kind、templateId/version、映射的 `kaiwu.project` kind | 只读 |

全局选项：`--json`、`--dry-run`、`--workspace <path>`（可在命令前/后）、`--help/-h`。`--workspace` 用于 `project create/init/copy` 时表示“同时登记到该工作区”；在 `workspace` 子命令中表示工作区根；也可用环境变量 `KAIWU_WORKSPACE`（显式 `--workspace` 优先）。

### 7.2 机器可读结果

成功：

```json
{
  "schema": "kaiwu.cli-result/1",
  "ok": true,
  "command": "project.create",
  "exitCode": 0,
  "changed": true,
  "dryRun": false,
  "data": { "projectId": "0193a0b7-...", "name": "my-app", "rootPath": "/abs/my-app" },
  "diagnostics": []
}
```

失败：

```json
{
  "schema": "kaiwu.cli-result/1",
  "ok": false,
  "command": "project.create",
  "exitCode": 3,
  "changed": false,
  "dryRun": false,
  "error": {
    "code": "PROJECT_DIRECTORY_EXISTS",
    "message": "目标目录已存在，拒绝覆盖：/abs/my-app",
    "details": { "target": "/abs/my-app" }
  },
  "diagnostics": []
}
```

规则：

- `--json` 时 stdout **只**输出一个 JSON 对象；人类日志、错误文本不得混入 stdout。
- 人类模式错误输出到 stderr，不改变 stdout 结构；不出现交互提示。
- 退出码：`0` 成功（含幂等无变化）；`1` 操作失败/校验失败/状态存在 error；`2` 参数或用法错误；`3` 冲突（目录已存在、非空、重名、嵌套 Git 等）。

### 7.3 稳定错误码（当前实现）

| 错误码 | 退出码 | 含义 |
|---|---|---|
| `USAGE_INVALID_ARGUMENT` | 2 | 参数缺失、未知参数、重复参数、非法值 |
| `PROJECT_DIRECTORY_EXISTS` | 3 | 目标目录已存在 |
| `PROJECT_DIRECTORY_NOT_EMPTY` | 3 | 就地初始化目录非空（除 `.git`/`.DS_Store`） |
| `PROJECT_ALREADY_INITIALIZED` | 3 | 目录已有 `kaiwu.project.json` |
| `PROJECT_INSIDE_PLATFORM_REPO` | 1 | 目标位于平台仓库内（含符号链接解析后） |
| `PROJECT_PATH_ESCAPE` | 1 | 目标经符号链接逃出工作区根 |
| `PROJECT_PARENT_NOT_DIRECTORY` | 1 | 目标上级存在但不是目录 |
| `PROJECT_PARENT_CREATE_FAILED` | 1 | 无法创建目标上级目录 |
| `NESTED_GIT_REPOSITORY` | 3 | 目标位于其他 Git 仓库内且未授权 |
| `GIT_UNAVAILABLE` / `GIT_INIT_FAILED` | 1 | Git 不可用或初始化失败 |
| `GIT_REPOSITORY_INVALID` | 1 | 已有 `.git` 但不是独立仓库根 |
| `WORKSPACE_NOT_FOUND` | 1 | 目录不存在或不是已初始化工作区 |
| `WORKSPACE_ALREADY_EXISTS` | 3 | 目录已是工作区 |
| `WORKSPACE_INSIDE_PLATFORM_REPO` | 1 | 工作区初始化目标位于平台仓库内 |
| `WORKSPACE_DIRECTORY_NOT_EMPTY` | 3 | 初始化目标非空 |
| `WORKSPACE_NESTED` | 3 | 在已有工作区内部初始化新工作区 |
| `WORKSPACE_MANIFEST_INVALID` | 1 | `kaiwu.workspace.json` 未通过契约校验 |
| `WORKSPACE_IDENTITY_MISMATCH` | 1 | 共享 Manifest 与本地层 workspaceId 不一致 |
| `WORKSPACE_LOCAL_DESCRIPTOR_INVALID` | 1 | 本地层文件不合法 |
| `WORKSPACE_EXTERNAL_MEMBER_INSIDE_ROOT` | 1 | 外部成员路径落在工作区根内 |
| `WORKSPACE_MEMBER_ID_DUPLICATE` / `WORKSPACE_PROJECT_DUPLICATE` | 1 | 有效工作区成员冲突 |
| `MEMBER_ID_CONFLICT` / `MEMBER_PATH_CONFLICT` | 3 | 新增成员与已有成员冲突 |
| `PROJECT_ALREADY_MEMBER` | 3 | 同一项目已登记在其他路径 |
| `MEMBER_NOT_FOUND` | 1 | relocate/remove 找不到成员 |
| `RELOCATE_PROJECT_ID_MISMATCH` | 3 | 新路径项目身份与成员不一致 |
| `PROJECT_MANIFEST_INVALID` | 1 | 项目 Manifest 缺失或校验失败 |
| `PROJECT_NOT_FOUND` / `PROJECT_DIRECTORY_NOT_FOUND` | 1 | 源/目标项目或目录不存在 |
| `PROJECT_NAME_INVALID` | 2 | 项目名称不是 2–40 位小写 kebab-case |
| `PROJECT_TITLE_INVALID` | 2 | 标题为空或含控制字符 |
| `TEMPLATE_UNKNOWN` | 2 | 不支持的模板；`details` 带 `template` 与可用列表 |
| `REPOSITORY_MEMBER_MUST_BE_EXTERNAL` | 1 | 非 Kaiwu 仓库只能登记为外部成员 |
| `DISCOVERY_ROOT_NOT_FOUND` / `DISCOVERY_ROOT_NOT_DIRECTORY` | 1 | 发现根不可用 |
| `FILE_READ_FAILED` / `FILE_WRITE_FAILED` / `INVALID_JSON` | 1 | 文件读写失败 |
| `INTERNAL_ERROR` | 1 | 未预期错误（保留，不应作为常规路径） |

### 7.4 幂等、预览与确认

- 新增/移除/迁移成员是幂等的：重复执行返回 `changed:false` 或 `removed:false`，不重复写文件。
- 所有写命令支持 `--dry-run`，返回计划且不创建目录/文件；`--dry-run` 下 `changed` 为 `false`。
- 当前命令没有破坏性删除磁盘项目的操作，因此不需要交互确认；未来若增加删除/覆盖类命令，必须引入显式确认参数并在 `--json` 中返回 `confirmationRequired`，不得以提示文字等待输入。

## 8. 项目创建体验与异常行为

### 8.1 场景矩阵

| 场景 | 推荐命令 | 目标位置 | 登记行为 |
|---|---|---|---|
| 当前目录下创建子项目 | `project create my-app` | `<cwd>/my-app` | 不登记；若当前目录是工作区根则登记到共享 Manifest |
| 指定绝对路径 | `project create my-app --path /abs/apps/my-app` | `/abs/apps/my-app`（缺失上级自动创建） | 不登记；加 `--workspace` 则按内外登记 |
| 指定相对路径 | `project create my-app --path ../apps/my-app` | 相对 cwd 解析 | 同上 |
| 当前空目录直接初始化 | `project init` / `project init ./dir` | 目录本身 | 不移动目录；不覆盖已有文件 |
| 在现有工作区下创建 | `cd <ws> && project create my-app` 或 `project create my-app --workspace <ws>` | `<ws>/projects/my-app` | 共享 Manifest 成员，写 `workspaceRef` |
| 在工作区外创建但登记 | `project create my-app --workspace <ws> --path /abs/my-app` | `/abs/my-app` | 本地层 `externalMembers`，写 `workspaceRef` |
| 在工作区外创建且不登记 | `cd /abs && project create my-app` | `/abs/my-app` | 无工作区写入 |
| 从模板创建 | `project create my-app --template <kind>` | 同上 | 模板列表见 `project templates` |
| 从已有项目复制 | `project copy <source> my-copy [--path ...]` | 同 create | 新 `projectId`、新 Git、排除秘密/依赖/`.git`/符号链接 |
| 将已有项目纳入工作区 | `workspace add <projectPath> --workspace <ws>` | 不移动项目 | root 内→共享；root 外→本地层；需有效 `kaiwu.project.json` |
| 将项目从工作区移出 | `workspace remove <memberId> --workspace <ws>` | 不移动、不删除项目 | 删除成员登记 |
| 移动/重命名后恢复识别 | `workspace relocate <memberId> <newPath> --workspace <ws>` | 不移动项目 | 校验 `projectId` 后更新 path，可跨内外边界 |

### 8.2 异常行为

| 情况 | 行为 | 保证 |
|---|---|---|
| 目标目录已存在 | `PROJECT_DIRECTORY_EXISTS`，退出 3 | 不写入、不覆盖、不删除已有内容 |
| 就地初始化目录非空 | `PROJECT_DIRECTORY_NOT_EMPTY`，退出 3 | 列出部分条目；不写入、不清理已有文件 |
| 已有 `kaiwu.project.json` | `PROJECT_ALREADY_INITIALIZED`，退出 3 | 不覆盖 Manifest |
| 项目/成员重名 | `MEMBER_ID_CONFLICT` 或 `PROJECT_ALREADY_MEMBER`，退出 3 | 不覆盖已有成员；提示 `--id` 或 `relocate` |
| 权限不足 | 文件系统错误映射为 `FILE_WRITE_FAILED` / `PROJECT_PARENT_CREATE_FAILED`，退出 1 | 失败回滚本次新建内容；不修改已有文件 |
| 路径非法 | `USAGE_INVALID_ARGUMENT` / `PATH_INVALID` / `PROJECT_PATH_ESCAPE` | 拒绝 NUL/控制字符、逃逸路径；不跟随外部符号链接写入 |
| 目标冲突/嵌套 Git | `NESTED_GIT_REPOSITORY`，退出 3 | 需换目录或显式 `--allow-nested-git` |
| 平台仓库内创建 | `PROJECT_INSIDE_PLATFORM_REPO`，退出 1 | 词法 + realpath 双重拒绝 |
| 模板未知 | 退出 2，`USAGE_INVALID_ARGUMENT` | 不创建目录 |
| Git 不可用/初始化失败 | `GIT_UNAVAILABLE` / `GIT_INIT_FAILED`，退出 1 | 回滚新项目目录/文件 |
| 生成/登记中途失败 | 回滚本次新建项目目录、新建的父目录、`git init` 生成的 `.git` | 不影响已有文件与已有成员 |
| 项目 Manifest 无效 | `PROJECT_MANIFEST_INVALID`，退出 1 | 不登记、不猜测、不自动修复 |

### 8.3 项目创建状态机

```text
[validate-arguments] ──invalid──> exit 2 (USAGE_INVALID_ARGUMENT)
        │
        ▼
[resolve-workspace] ──not-found/invalid──> exit 1
        │
        ▼
[resolve-target] ──> [preflight]
        │                 ├─ target exists ───────────────> exit 3 PROJECT_DIRECTORY_EXISTS
        │                 ├─ inside platform repo ─────────> exit 1 PROJECT_INSIDE_PLATFORM_REPO
        │                 ├─ symlink escape ───────────────> exit 1 PROJECT_PATH_ESCAPE
        │                 └─ inside foreign git repo ──────> exit 3 NESTED_GIT_REPOSITORY
        ▼
[allocate-project-id (UUIDv7)]
        │
        ▼
[render-template-files] ──failure──> cleanup new dirs ──> exit 1
        │
        ▼
[write kaiwu.project.json (wx)] ──failure──> cleanup ──> exit 1
        │
        ▼
[git init -b main (optional, default on)] ──failure──> cleanup ──> exit 1
        │
        ▼
[register workspace member (optional)] ──failure──> cleanup project + .git ──> exit 1/3
        │
        ▼
[return machine result] ──> exit 0
```

`project init` 使用临时同级目录生成后 `rename` 到目标空目录，保留已有 `.git`，失败只清理本次移动的条目；`project copy` 先扫描复制计划（跳过符号链接/秘密/依赖/`.git`），复制完成后写新 Manifest 并初始化新 Git，失败清理整个新目录。

## 9. 项目发现算法

`discoverProjects(root, { maxDepth=4, maxEntries=20000, followSymlinks=false })`：

```text
realRoot = realpath(root)；不存在/非目录 → DISCOVERY_*
queue = [(realRoot, depth=0)]；visitedReal = {realRoot}；budget = maxEntries
while queue 非空 and not truncated:
  (dir, depth) = dequeue
  entries = readdir(dir) 按名称排序
  for entry in entries:
    if visitedEntries >= maxEntries: truncated = true; break
    visitedEntries += 1
    if entry 是符号链接:
      skippedSymlinks += 1
      if followSymlinks:
        target = realpath(entry)
        仅当 target 在 realRoot 内、是目录、未访问: 入队（depth+1）
      continue
    if entry 不是目录: continue
    if entry.name in {.git,node_modules,dist,build,out,coverage,.next,.cache,.turbo,.venv,venv,.data,...}: continue
    if dir/entry.name/kaiwu.project.json 存在:
      if 不是普通文件: 记 invalid（PROJECT_MANIFEST_NOT_REGULAR_FILE）
      else loadProjectManifest → 有效则加入 projects；无效则加入 invalid
      // 不下降：项目内部目录不再被当作独立项目候选
      continue
    if depth < maxDepth: 入队（depth+1）
return { projects(按 relativePath 排序), invalid, skippedSymlinks, visitedEntries, truncated }
```

约束：

- 发现只读，不写任何文件，不自动加入工作区；登记必须显式 `workspace add`。
- 先按 `realpath` 去重，避免符号链接/大小写别名重复；`followSymlinks` 仍限制在扫描根内。
- 预算耗尽时 `truncated: true`，结果可能不完整，调用方必须检查该字段。
- 发现结果不是成员关系；`workspace status` 只校验已声明成员，不做全盘扫描。

## 10. 路径安全与异常处理

1. **词法边界 + realpath 边界**：平台仓库判断同时检查词法路径与解析后的真实路径；共享工作区成员路径要求词法在 root 内，且解析后仍在 root 内；外部成员必须在 root 外。
2. **拒绝覆盖**：项目创建用 `mkdir`（非递归）或 `writeFile(..., { flag: 'wx' })`；模板渲染前检查目标不存在；`project init` 只允许空目录或仅 `.git`。
3. **原子写入**：工作区 Manifest/本地层先写同目录临时文件再 `rename`，读者不会看到半写状态。
4. **失败回滚**：创建项目失败清理本次新目录、新建父目录；`init` 清理本次移动的顶层条目与本次创建的 `.git`；不触碰已有文件。
5. **不跟随符号链接写入**：模板复制跳过符号链接；项目复制跳过符号链接；发现默认不跟随；工作区成员经 realpath 校验。
6. **控制字符**：名称/标题/路径/描述拒绝 NUL 与控制字符；slug 与 memberId 使用白名单正则。
7. **跨平台**：输出路径使用平台路径；Manifest/本地层相对路径用 POSIX `/`；Windows 下路径比较折叠大小写；跨盘符时本地层保存绝对路径。
8. **中断恢复**：原子写保证工作区文件不半写；`project init` 的临时目录 `.kaiwu-init-*` 若因进程被杀残留，不影响目标目录（目标仅移动完成的条目，可能需人工检查）；`workspace status` 可发现成员缺失并通过 `relocate` 恢复；`workspace add` 可重新登记。

## 11. Git 仓库隔离规则

| 规则 | 实现 |
|---|---|
| 每个项目默认拥有独立 Git 仓库（`git init -b main`） | `project create/init/copy` 默认 `git=true`，`--no-git` 显式关闭 |
| 不创建远端、不提交、不推送、不改 Git 配置 | 只调用 `git init -b main` 与只读 `git rev-parse` |
| 项目不能创建在平台仓库内 | 词法 + realpath 双重检查 |
| 项目不能默认嵌套在别的 Git 仓库中 | 创建前检查最近存在祖先的 `git rev-parse --show-toplevel`；除非该祖先就是所选工作区根，或 `--allow-nested-git` |
| 工作区根自身可以是 Git 仓库，但项目仍须有自己的 `.git` | 工作区根是 Git 仓库时允许在 `projects/` 下创建；`workspace status` 检测成员根是否为独立 worktree 根 |
| 成员不是独立 Git 根时报错 | `MEMBER_NESTED_GIT_REPOSITORY`（error）；未初始化 Git 报 `MEMBER_NOT_GIT_REPOSITORY`（warning） |
| 非 Kaiwu 仓库成员 | `kind=repository`，允许位于父仓库内，仅 warning `MEMBER_IN_PARENT_GIT_REPOSITORY` |
| 复制项目不继承原 Git 历史/远端 | 不复制 `.git`；复制后重新 `git init -b main` |
| 移动/重命名不改变项目身份 | `projectId` 在 Manifest 中不变；`relocate` 校验 `projectId` |

## 12. CLI 与 AI Agent 接口契约

Agent 调用规则：

1. 始终使用 `--json`；只解析 stdout 的 `kaiwu.cli-result/1` 对象；不解析人类文本、不依赖颜色或提示符。
2. 以 `exitCode` 与 `ok` 判断结果；错误读取 `error.code`、`error.message`、`error.details`，不要用 message 做分支。
3. 写操作先 `--dry-run` 获取计划；确认目标路径、模板、工作区登记范围后再执行。
4. 需要工作区上下文时显式传 `--workspace <root>`，不依赖当前 shell 状态；`KAIWU_WORKSPACE` 仅作为可选默认。
5. 命令不交互；若未来出现需要确认的破坏性操作，CLI 必须返回 `confirmationRequired` 与退出码 3，Agent 不得伪造确认。
6. 超时/中断后，Agent 先执行 `workspace status` 或重新读取 `kaiwu.project.json` 判断实际状态，再决定重试；幂等命令可安全重试，冲突错误不得盲目覆盖。
7. 执行日志：stdout 只放结果；需要日志时写 stderr 或由 Agent 记录 argv、cwd、exitCode、错误码与耗时。

Agent 工具描述示例：

```json
{
  "name": "kaiwu_project_create",
  "description": "Create an independent Kaiwu project with its own manifest and Git repository.",
  "input": {
    "type": "object",
    "required": ["name"],
    "properties": {
      "name": { "type": "string", "pattern": "^[a-z0-9]+(?:-[a-z0-9]+)*$" },
      "title": { "type": "string" },
      "path": { "type": "string" },
      "workspace": { "type": "string" },
      "template": { "type": "string" },
      "dryRun": { "type": "boolean" }
    }
  },
  "exec": "kaiwu project create <name> --json [--path ...] [--workspace ...] [--template ...] [--dry-run]",
  "result": "kaiwu.cli-result/1"
}
```

## 13. 完整开发生命周期

| 步骤 | 用户/Agent 动作 | 本专项承载 | 后续 owner |
|---|---|---|---|
| 1. 安装或调用 CLI | `npx @kaiwu/cli`（目标）或 `node kaiwu.ts`（开发） | 分发设计（§6）；开发入口已实现 | W8 打包发布 |
| 2. 选择或创建工作区 | `workspace init` / `workspace list` / `workspace status` | 已实现 | — |
| 3. 选择项目创建位置 | `project create` 默认、`--path`、工作区 `projects/` | 已实现 | — |
| 4. 创建项目 | `project create` / `init` / `copy` | 已实现 | — |
| 5. 初始化项目 Manifest | 生成 `kaiwu.project.json`（UUIDv7、locations、sourcePolicy） | 已实现 | S09 补充 Profile/命令声明 |
| 6. 选择应用类型和可视化模板 | `--template <kind>`；`project templates` | 已实现（8 profiles） | S07/S09 模板演进 |
| 7. 生成产品蓝图 | 项目上下文/产品意图 | 本专项不拥有 | S01/S12 Project Studio |
| 8. AI 读取项目上下文 | 读取项目 `AGENTS.md`、Manifest、`project-context.json` | 新项目生成上下文模板；Manifest 可被解析 | S12 上下文组装 |
| 9. AI 制定开发任务 | 任务拆解 | 不拥有 | S12 |
| 10. AI 通过统一工具接口执行开发 | Agent 调用 CLI/工具 | CLI 契约（§12） | S12 + 各工具 |
| 11. 构建、测试和验证 | 项目自身命令；`workspace status` 校验工程边界 | 项目独立 Git/依赖边界已保证 | 项目自身 + S13 |
| 12. 接入数据库、存储及第三方服务 | 项目按需消费能力资产/适配器 | 不强制 | S08/S10 |
| 13. 部署项目 | 项目自身部署流程 | 不拥有 | S13 |
| 14. 持续运营和维护 | 项目生命周期 | 不拥有 | S13 |
| 15. 项目迁移、导出和恢复 | `relocate`、`remove` + `add`、复制/备份 | 已实现工作区登记迁移；项目内容导出不在本轮 | S13/后续 WP |

依赖关系：

- 平台仓库拥有契约、模板、CLI；**项目运行时不得反向依赖平台仓库**。
- CLI 只在创建/管理时依赖模板与契约；生成后的项目可独立安装、构建、测试、运行。
- 工作区 Manifest/本地层只保存引用与路径，不保存项目源码、秘密、依赖或运行状态。
- 模板升级不自动修改已生成项目；项目 Manifest 升级必须显式、可回滚。

## 14. 与现有架构的兼容和迁移

1. **共享契约零破坏**：`kaiwu.project/1`、`kaiwu.workspace/1` Schema、现有 `project-model` 解析器/分析器/解析器行为未修改；新增 `generateUuidV7` 为可选导出。
2. **生成器向后兼容**：`createProduct` 新增输出 `kaiwu.project.json` 与 `projectId`/`manifestPath` 返回字段；原有输入、模板文件、`project.config.json` 语义保留；`--dry-run` 文件列表新增 Manifest。
3. **旧项目迁移**：已有项目若没有 `kaiwu.project.json`，`workspace add` 会拒绝并提示 `PROJECT_MANIFEST_INVALID`；迁移路径是按 `kaiwu.project/1` 补写 Manifest（可从生成器产物参考最小结构），不自动改写旧项目。旧 `project.config.json` 不被本专项读取或删除。
4. **旧工作区配置**：`kaiwu.workspace-config/1` 与 `tooling/workspace/workspace.ts` 保持可用；本专项不自动迁移，不双写。
5. **PR #51 依赖**：`project-inspect` 与根 `kaiwu.project.json` 仍在 PR #51，本分支不依赖、不重复引入；PR #51 合并后可把 `project-inspect` 作为 `workspace status` 的补充只读工具。
6. **回滚**：本专项改动集中在新增文件、生成器附加输出与根 CLI 路由；回滚可删除新增 manager 模块/测试/文档并撤销生成器 Manifest 输出与路由，不影响已有项目。
7. **风险**：发布打包尚未完成；当前 CLI 运行仍需平台仓库模板/源码；Windows 与权限错误未在 CI 实测；生成 Manifest 的 `commands` 暂为空，需 S09 接入；本地层与共享 Manifest 双文件写入在跨边界 relocate 时非事务（先写目标层再写来源层），极端中断可能需 `workspace status` + `add/relocate` 修复。

## 15. 测试与验收

已实现测试：

- `platform/public/contracts/project-model/tests/identity.test.ts`：UUIDv7 位布局、唯一性、Schema 有效性、非法输入。
- `platform/tools/tests/create-product.test.ts`：新增“生成有效 `kaiwu.project/1`、稳定 projectId、workspaceRef、非法 projectId 拒绝”用例；原有 profile 用例保留。
- `tooling/workspace/tests/project-manager.test.ts`：工作区初始化、工作区内项目、外部项目、attach/幂等/remove/relocate、跨边界迁移、嵌套 Git 检测、repository 成员、就地初始化、复制隔离、平台仓库/嵌套 Git/覆盖拒绝、发现算法。
- `tooling/workspace/tests/manager-cli.test.ts`：JSON 成功/失败 envelope、退出码 0/1/2/3、dry-run 不写入、移动后 status 失败与 relocate 恢复、人类模式错误走 stderr、根 `kaiwu.ts` 路由。

验收标准：

1. 在临时目录执行 `workspace init` → `project create`（工作区内）→ `workspace status`，退出码 0，Manifest 通过 `loadProjectManifest` 与 `resolveProjectLocations`。
2. 工作区外项目 `--path` 创建后进入本地层，不生成共享 Manifest；`workspace status` 通过。
3. 项目移动后 `status` 失败（exit 1），`relocate` 后恢复（exit 0），`projectId` 不变。
4. `project init` 非空目录、`project create` 已存在目录、`workspace add` 重复路径冲突均返回退出码 3 且不覆盖文件。
5. 平台仓库内创建被拒绝；嵌套 Git 未授权被拒绝，授权后可创建。
6. `--json` 输出可被 `JSON.parse` 直接解析，stdout 无额外文本；错误码稳定。
7. `--dry-run` 不产生目标目录或工作区文件。
8. 复制项目不复用原 `.git`、不复制 `.env` 与符号链接，源项目不变。
9. 根 `kaiwu.ts workspace|project ...` 与直接 CLI 输出一致。
10. 现有 `project-model` 与 `tooling/workspace` 既有测试不回归（受沙箱限制的基线失败除外，需在 CI 复核）。

## 16. 施工切分与全局任务 DAG

本专项已加入[全局建设任务 DAG](../workflows/全局建设任务DAG.md)，节点为 `W0–W10`：

- `W0` 现状审计（完成）；
- `W1` 概念与契约设计（完成，本文）；
- `W2` UUIDv7 身份生成（完成）；
- `W3` 生成器 Manifest 输出（完成，依赖 W2）；
- `W4` 本地工作区层与有效工作区模型（完成，依赖 W1/W2）；
- `W5` 统一 CLI 与错误契约（完成，依赖 W2/W3/W4）；
- `W6` 测试与验收（完成）；
- `W7` 文档与索引回写（完成）；
- `W8` 独立 ESM 包与脱离平台仓库验证（proposed，未施工）；
- `W9` S03/S04 消费者接入本地层（proposed，未施工）；
- `W10` PR 集成、CI 与用户验收（in_progress，等待提交/CI）。

## 17. 未完成项与后续

1. **CLI 发布打包**：尚未生成 `dist`、`bin` 与 npm 包；发布前需完成模板/契约内置、Ports/Adapters 抽离、脱离平台仓库 smoke test。
2. **`project-inspect` 集成**：PR #51 合并后可将 `project-inspect` 能力复用到 `workspace status` 的只读摘要；当前不重复实现。
3. **Manifest 命令声明**：生成 Manifest 的 `commands` 为空；S09 Profile 接入后由项目/生成器填充，不在本专项伪造。
4. **S03 本地层消费**：`project-model` 的 `resolveWorkspace` 只读共享 Manifest；本地层由 CLI/工具消费，未修改 S03 解析器。是否需要正式 `resolveEffectiveWorkspace` 由后续 WP 决定。
5. **跨平台与权限**：Windows 路径/权限错误、只读目录、网络盘未在 CI 实测。
6. **并发写**：同一工作区并发 add/remove 没有文件锁；原子 rename 防止半写，但最后写入者胜出；需要并发安全的场景由后续 WP 加锁/比较并交换。
7. **项目导出/备份**：本专项只覆盖工作区登记迁移，不提供项目内容导出/恢复工具。
