# ADR-0079 — 运行时中立与 Node.js 仅作为开发工具链

- Status: accepted
- Date: 2026-12-27
- 编号更正：原编号 ADR-0073（与 2026-12-26 的《TypeScript 统一第一方源码与运行时解耦》编号重复）；2026-12-27 经技术主控裁决更正为 ADR-0079，决策正文不变、原编号不再使用。
- Decider: Kaiwu Chief Architect
- Supersedes in part: ADR-0072（Node 26 强制基线部分）
- Related: ADR-0070、ADR-0071、`../architecture/最终顶层架构定稿与完整施工总令.md`
- Does not authorize: 全仓 Node 版本升降级、为追求多运行时重写现有适配器、破坏现有工具链的机械迁移。

## 背景

ADR-0072 把 Node 26 Active LTS 定为新 Node 工具和独立 Node 产品的默认工程基线，同时其表述容易被读成「所有 Kaiwu 平台与产品都必须以 Node 26 作为生产运行时」。最终顶层架构明确要求：

- TypeScript 是源码语言，不是运行时；
- 平台核心应尽量 runtime-agnostic，不强制绑定 Node.js 生产运行时；
- Node.js 可以作为构建、测试、Lint、打包、包管理等开发工具链依赖；
- 不得把某个 Node 版本设为所有产品的强制生产运行时基线。

## 决策

1. **Kaiwu 平台核心与产品业务核心不强制 Node.js 生产运行时**。Domain、Application、通用契约与共享类型不得依赖 Node 专有 API；目标运行环境按模块声明。
2. **运行时特有能力通过适配器隔离**：Node Adapter、Workers Adapter、Browser Adapter 分别承载对应运行时能力；不得假设 Workers 具备完整 Node 环境。
3. **Node.js 定位为开发工具链**：构建、类型检查、测试、包管理、CLI 开发可使用 Node；CI 当前使用 Node 26 仅表示平台工程工具链版本，不是所有产品的运行时要求。
4. **产品运行时依赖单独记录**：每个产品的 `package.json` / 部署配置明确其运行时（Node、Workers、Deno、Bun、浏览器等）；模板按目标类型选择，不把 Node 模板当作唯一模板。
5. **ADR-0072 的 TypeScript 7.1.2 锁定、显式类型检查（tsc --noEmit）、ESM 优先、目标专用构建管线继续有效**；其「Node 26 为所有新项目默认生产基线」的表述由本 ADR 修正。
6. 新项目可按其工具链声明 `engines`，但不得把平台工程工具链版本强制传播到所有历史项目或不同运行时的产品。

## 后果

- 平台治理标准、模板说明、根指令与 CI 注释必须区分「开发工具链依赖」与「产品运行时依赖」。
- 平台能力包需在 manifest/README 中说明支持的运行环境（浏览器 / Node / 通用）。
- 现有 Node 参考项目（`projects/`、`templates/standalone`、`examples/`）保留为 Node 目标示例，不作为其他运行时产品的强制基线。
- 现有基于 Node 的平台工具（`platform/tools/*.mjs`、`kaiwu.ts`）继续作为开发工具链使用，不要求迁移为其他运行时。

## 验收

- 治理索引、TypeScript 标准、模板说明与根/平台指令均不再宣称 Node 26 是所有产品的强制生产运行时。
- 能力包与模板中运行时依赖可被识别；平台门禁不因某产品选择非 Node 运行时失败。
- 类型检查仍由本地锁定的 TypeScript 编译器执行，Node 类型剥离不计作类型检查。
