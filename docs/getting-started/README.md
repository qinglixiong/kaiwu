# 快速上手

> 命令与参数以 `node kaiwu.ts --help` 和 [`reference/`](../reference/README.md) 为准；本页只给最短路径。

## 1. 环境

- 开发工具链：Node.js（平台当前使用 Node 26 作为工程工具链）与 npm。
- TypeScript 编译器固定在仓库 `devDependencies`，版本见根 `package.json`；不要使用全局 `tsc`。
- 运行时依赖按产品目标单独声明：Kaiwu 不强制所有产品运行在 Node.js 上。

```bash
npm ci
npm run typecheck
```

## 2. 验证平台（按需手动）

```bash
npm run check                # 手动诊断：密钥不入库 + 类型检查
npm run test:scope   # 诊断：按改动影响面选测（只跑依赖闭包含本次改动的用例）
npm run check:docs           # 手动诊断：文档入口、链接、内联路径与 ADR 索引
npm run contracts:check      # 手动诊断：契约类型与生成物一致
```

没有自动 CI 门禁，也没有合并前必过的检查；按改动风险选需要的命令。

## 3. 创建一个独立产品

输出目录必须在平台仓库之外：

```bash
node kaiwu.ts product create --id my-product --title "My Product" --out ../products/my-product --git-init
cd ../products/my-product
npm install
npm run typecheck
npm run build
npm run test:scope   # 诊断：按改动影响面选测（只跑依赖闭包含本次改动的用例）
npm run check
```

生成的产品拥有自己的 `package.json`、TypeScript 配置、契约、测试与构建入口，不读取平台仓库路径。

## 4. 接入平台能力

```bash
node kaiwu.ts capability list
node platform/tools/copy-asset.ts platform/frontend/components/button --project <项目目录>
node platform/tools/copy-asset.ts --diff <项目目录> button
node platform/tools/copy-asset.ts --upgrade <项目目录> button --apply
```

能力以源码拷贝 + provenance 凭证交付；卸载前会扫描引用，项目侧删除资产目录即可退出。

## 5. 工作区与多个独立项目

工作区管理多个独立项目，但不会把它们合并成一个仓库或运行时；项目可以放在工作区 `projects/` 下，也可以位于任意其他路径。推荐让工作区与平台仓库同级：

```bash
node kaiwu.ts workspace init ~/Kaiwu --name "My Workspace"
cd ~/Kaiwu
node kaiwu.ts project create my-shop --title "My Shop" --template browser-web-app --json
node kaiwu.ts project create my-blog --path ~/apps/my-blog --title "My Blog" --json
node kaiwu.ts workspace status --json
```

- 每个项目拥有自己的 `kaiwu.project.json` 与独立 Git 仓库；`--json` 输出稳定的 `kaiwu.cli-result/1` 结果对象，适合 AI Agent 调用。
- 移动项目后执行 `workspace relocate <memberId> <newPath>` 恢复识别；`workspace remove <memberId>` 只移除登记，不删除磁盘项目。
- 完整命令、异常行为与设计见 [仓库目录与模块职责](../../platform/governance/architecture/仓库目录与模块职责.md)；既有开发工作区助手见 [`tooling/workspace/`](../../tooling/workspace/README.md)。
