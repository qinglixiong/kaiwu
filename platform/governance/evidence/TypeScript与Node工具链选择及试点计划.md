**状态：evidence / superseded。** 本试点计划已由 ADR-0072（Node 工具链范围）和 ADR-0073（TypeScript 统一第一方源码与运行时解耦）取代。只保留当时实验事实；不得单独据此决定当前 Node 生产运行时或 MJS 例外。

---

# TypeScript / Node 工具链选择与试点计划

> 状态：accepted / implementation and pilot required
> 日期：2026-12-26
> 目标：为平台与独立产品建立一致、低复杂度、可验证的 TypeScript 工程闭环。

## 1. 最新官方事实

- TypeScript 7.1 于 2026-12-17 发布；npm 当前 stable 为 7.1.2。官方说明 tsc 类型检查可发现类型错误，类型语法编译为可运行 JavaScript。
- Node 26 于 2026-10-28 进入 Active LTS，计划维护至 2029-04-30；Node 24 为 Maintenance LTS，Node 22 为 Maintenance LTS。
- Node 22.18+、24.12+、25.2+ 的原生 TypeScript type stripping 已稳定；但 Node 只剥离可擦除类型语法，不执行类型检查，也不读取 tsconfig.json。Node 文档推荐 TS 5.8+ 与 module=nodenext、rewriteRelativeImportExtensions、erasableSyntaxOnly、verbatimModuleSyntax 等配置。
- Node 原生 TS 不支持 TSX，也不会转换需要运行时代码生成的 enum、参数属性等语法；路径别名不会自动转换。

官方来源：
- TypeScript 7.1 发布说明：https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/
- TypeScript npm 稳定版本：https://www.npmjs.com/package/typescript
- Node TypeScript 模块文档：https://nodejs.org/api/typescript.html
- Node 发布周期：https://nodejs.org/en/about/previous-releases

## 2. 决策方向

推荐平台 CLI / 工具与独立 Node 产品默认采用：
- Node 26 Active LTS 作为新工程默认开发与 CI 版本；在迁移窗口内验证 Node 24 兼容性。Node 22 仅作为存量兼容测试，不作为新项目默认。
- TypeScript 7.1.2 精确锁定于试点模板，使用本地 devDependency 与 lockfile，不使用浮动 latest。
- ESM-only 默认；package.json 明确 type=module。
- Node 运行时可直接执行满足 erasable syntax 限制的 TS 源码；但必须独立执行 tsc --noEmit。
- Node 工具脚本允许 MJS 薄入口，复杂实现放 TS。
- 浏览器/Worker 不直接把 Node type stripping 当作构建器；使用与目标环境匹配的构建器/打包器并执行类型检查。
- 不强制每个产品使用相同 bundler；统一的是 TypeScript 类型检查、ESM 契约、测试和验证要求。

## 3. tsconfig 基线候选

Node 原生 TS 源码试点建议：
- target: ESNext
- module: NodeNext
- moduleResolution: NodeNext
- noEmit: true
- strict: true
- skipLibCheck: true（仅第三方声明性能权衡，不能屏蔽项目自身错误）
- erasableSyntaxOnly: true
- verbatimModuleSyntax: true
- rewriteRelativeImportExtensions: true
- allowImportingTsExtensions: true
- types: 明确列出所需运行时类型，避免无意引入 DOM 或 Node 全局。

浏览器代码采用独立 tsconfig，明确 DOM lib 与构建目标；Worker 代码采用独立 tsconfig，明确 Worker lib 与 Cloudflare 类型来源。禁止用一个混杂 DOM/Node/Worker 全局的 tsconfig 掩盖运行环境边界。

## 4. 试点范围

首个试点选择 platform/tools/templates/standalone：
- 现有业务源码已是 TS，但 build.mjs 仅做 stripTypeScriptTypes，没有完整类型检查。
- 保留 MJS server/build/check 作为薄工具入口，业务逻辑保持 TS。
- 增加本地 TypeScript devDependency、精确版本和锁文件。
- 增加 tsconfig 与 typecheck 脚本。
- CI/项目 check 必须真实执行 tsc --noEmit。
- 构建继续生成可运行的 ESM 产物，并验证相对导入、JSON imports 和浏览器路径。
- 复制到独立目录后完成 npm ci、typecheck、build、test、start 冒烟。

## 5. 不在本次试点中做

- 不把全仓所有 MJS 转成 TS。
- 不更换所有项目的运行时或 bundler。
- 不更改 Cloudflare Worker 部署链，直到单独完成 Workers 试点。
- 不升级所有 PR workflow 的 Node 版本，直到 clean checkout 验证通过。
- 不使用全局 TypeScript 安装、npx latest 或网络临时下载作为 CI 依赖。

## 6. 验收标准

1. 独立 checkout 可 npm ci。
2. npm run typecheck 真实执行本地 tsc 且严格模式通过。
3. npm run build 生成预期 ESM 产物；重复构建确定性。
4. npm test 运行项目测试并覆盖 API/契约/静态资源。
5. npm start 可启动，健康检查与静态页面可访问。
6. 项目脱离 Kaiwu 仓库后仍可执行上述命令。
7. CI 对最终提交 SHA 运行 install/typecheck/build/test。
8. 失败时保留原有运行路径，能够回滚模板与生成器改动。

## 7. 下一步

完成 standalone 模板试点后，再决定平台工具、host 项目模板、React/TSX 项目模板与 Cloudflare Workers 模板的具体构建工具。选择依据是 clean-checkout 实验和实际运行时兼容性，而不是偏好或目录统一。
