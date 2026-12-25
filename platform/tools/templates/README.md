# Product templates · internal design notes

> 状态：transitional / 不能作为最终产品生成模板验收
> 目标：提供一个具体的 Node service starter；它只是模板之一，不定义所有产品的目录或运行时。

## 当前事实

模板位于本目录，生成器为 `platform/tools/create-product.mjs`。当前模板声明 Node 26、TypeScript 7.1.2，并有前后端 TypeScript 源码和静态 typecheck 配置；但仍生成第一方 MJS build/check/server 脚本和 `.mjs` 测试，并复制旧 `project-gate 0.1.2`。旧 gate 仍固定项目目录形态。

因此，当前模板不能被描述为已完整满足 ADR-0073/0075。当前 `project.config.json.tpl` 仍使用旧 `kaiwu.product/1` 声明形状，`check.mjs` 仍按旧 gate 结构检查；这不是 ADR-0075 的目标产品声明契约。生成器和模板迁移完成前，必须在项目验收报告中明确这些限制。

## 目标状态

- 这是一个 Node 26 Node-service 模板，不是平台通用运行时要求。
- 第一方源码、build/check/server/test 和维护脚本统一 TypeScript + ESM；不新增手写 MJS。
- TypeScript 7.1.2 本地锁定，真实 `tsc --noEmit` 是独立 typecheck；Node type stripping 只负责运行/转译。
- 目录只是该模板的默认选择，不作为所有产品的强制结构；项目可按 ADR-0075 调整。
- 删除旧 project-gate 0.1.2，接入 ADR-0075 的项目声明和真实安全不变量检查。
- 生成产品在平台仓库外，独立安装、类型检查、构建、测试、运行；不引用平台私有源码。
- 模板清单、生成器、测试和 README/AGENTS 模板必须一致。

## 交付验证

执行 AI 必须在 clean checkout 生成一个真实临时项目，检查生成文件清单和依赖，运行 typecheck/build/test/start，确认无 MJS 第一方维护源码、无旧 project-gate、无固定七目录门禁，再将模板和生成器的最终 SHA 报告给架构负责人。
