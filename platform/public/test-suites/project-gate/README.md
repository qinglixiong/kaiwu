# project-gate

> 消费侧桶 \`public\` · 种类 \`test-suites\` · 版本 \`0.2.0\` · 来源 \`platform/public/test-suites/project-gate\`

## 职责

自包含的产品声明与安全准入能力。项目目录完全按业务职责自适应；本门禁不规定顶层目录名、固定入口文件、目录深度、文件数量或源码行数。

唯一产品声明契约为随包版本化的 \`data/product.schema.json\`，声明文件为项目根目录的 \`project.config.json\`（\`kaiwu.product/2\`）。门禁验证：

- 产品身份、类型、运行目标和入口路径；
- TypeScript / ESM 源码政策与显式说明的非 TS 例外；
- argv 命令、真实存在的契约文件和契约版本；
- 已安装能力副本与版本清单、出处凭证、契约面和卸载证据；
- 路径遍历、符号链接逃逸、私钥与敏感凭证文件。

\`contracts\` 可以为空；产品可以采用 \`apps/\`、\`services/\`、\`packages/\`、\`components/\`、\`migrations/\` 或任何有清晰职责的目录名。

## 契约面

公开函数：\`checkProjectDir(dir)\`、\`gateProfile()\`、\`loadGateDefinition()\`、\`loadGateManifest()\`、\`listRelFiles()\`。

本包不依赖平台仓库路径；产品仓库携带版本化副本，运行时只做本地相对读取。

## 升级与退出

通过平台资产升级工具显式同步 \`project-gate 0.2.0\`，重跑项目 \`check.ts\` 和 \`tests/*.test.ts\`。退出时移除 \`assets/project-gate/\` 并替换项目自有检查入口；不要求产品运行时依赖平台仓库。

## 版本说明

0.2.0 退役固定七目录、固定 contracts 文件集、目录深度、文件数量和行数上限。旧版 0.1.x 仅作为迁移历史，不得用于新产品准入。