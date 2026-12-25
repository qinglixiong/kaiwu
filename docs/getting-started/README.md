# 快速上手

> 命令与参数以 `node kaiwu.mjs --help` 和 [`reference/`](../reference/README.md) 为准；本页只给最短路径。

## 1. 环境

- 开发工具链：Node.js（平台当前使用 Node 26 作为工程工具链）与 npm。
- TypeScript 编译器固定在仓库 `devDependencies`，版本见根 `package.json`；不要使用全局 `tsc`。
- 运行时依赖按产品目标单独声明：Kaiwu 不强制所有产品运行在 Node.js 上。

```bash
npm ci
npm run typecheck
```

## 2. 验证平台

```bash
node kaiwu.mjs check          # L1 默认：当前变更相关的局部检查
node kaiwu.mjs check --fast   # L0 秒级安全与一致性
node kaiwu.mjs verify --full  # L3 全量，阶段性验收使用
npm run check:docs            # 文档入口与相对链接
```

## 3. 创建一个独立产品

输出目录必须在平台仓库之外：

```bash
node kaiwu.mjs product create --id my-product --title "My Product" --out ../products/my-product --git-init
cd ../products/my-product
npm install
npm run typecheck
npm run build
npm test
npm run check
```

生成的产品拥有自己的 `package.json`、TypeScript 配置、契约、测试与构建入口，不读取平台仓库路径。

## 4. 接入平台能力

```bash
node kaiwu.mjs capability list
node platform/tools/copy-asset.mjs platform/frontend/components/button --project <项目目录>
node platform/tools/copy-asset.mjs --diff <项目目录> button
node platform/tools/copy-asset.mjs --upgrade <项目目录> button --apply
```

能力以源码拷贝 + provenance 凭证交付；卸载前会扫描引用，项目侧删除资产目录即可退出。

## 5. 多仓库工作区

工作区只协调多个独立 checkout，不合并仓库。见 [`tooling/workspace/`](../../tooling/workspace/README.md) 与 [`独立产品脚手架与工作区接入设计.md`](../../platform/governance/standards/独立产品脚手架与工作区接入设计.md)。
