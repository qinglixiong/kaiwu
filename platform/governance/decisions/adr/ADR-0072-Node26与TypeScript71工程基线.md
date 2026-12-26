# ADR-0072 — Node 26 Active LTS 与 TypeScript 7.1 工程基线

- Status: superseded in part by ADR-0073（Node 26 作为所有产品强制生产运行时的部分被修正；TypeScript 7.1.2 锁定与显式类型检查继续有效）
- Date: 2026-12-26
- Decider: Kaiwu Chief Architect
- 状态：superseded in part（由 ADR-0073 修正 Node 生产运行时部分）
- 日期：2026-12-26
- deciders：Kaiwu Chief Architect
- next_review_due：2027-06-26
- Scope: new Kaiwu platform tooling, Node-target product templates, and CI dev-toolchain defaults after compatibility validation. Not a production runtime requirement for all products.
- Related: ADR-0070, ADR-0071, TypeScript与Node工具链选择及试点计划.md
- Does not authorize: immediate whole-repository Node upgrade, mass dependency upgrades, or a universal browser/Worker bundler choice.

## 背景

The repository currently uses Node 22 in CI and has TypeScript source in some projects, but native type stripping is sometimes treated as if it were type checking. The current official release schedule and TypeScript release status have moved forward.

Official facts checked on 2026-12-26:
- Node 26 is Active LTS (LTS began 2026-10-28; scheduled EOL 2029-04-30).
- Node 24 and Node 22 are Maintenance LTS.
- TypeScript 7.1 was released 2026-12-17; npm latest stable is 7.1.2.
- Node native TypeScript support strips erasable syntax but does not type-check and ignores tsconfig.json.

Sources:
- https://github.com/nodejs/Release
- https://nodejs.org/en/about/previous-releases
- https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/
- https://www.npmjs.com/package/typescript
- https://nodejs.org/api/typescript.html

## 考虑过的选项

- 继续把 Node 22 作为所有新项目的默认：拒绝。Node 26 已进入 Active LTS，但存量仓库仍需单独验证。
- 立即把全仓 CI 和所有项目统一升级 Node 26：拒绝。旧工具链、第三方依赖和 Workers/Browser 目标必须逐仓兼容验证。
- 使用 Node 原生 TypeScript strip 代替类型检查：拒绝。运行时剥离不执行静态类型分析。
- 所有运行时统一使用一个 bundler：拒绝。Node、Browser、Cloudflare Workers 的模块/资产/运行限制不同。
- 本 ADR 选择：新 Node 工具和独立 Node 产品采用 Node 26 + 本地锁定的 TypeScript 7.1.2；存量和其他运行目标分别验证。

> 状态更新（2026-12-27）：Node 26 仅作为平台开发工具链与 Node 目标产品模板的工程基线；Kaiwu 核心不强制 Node.js 生产运行时。详见 [ADR-0073](./ADR-0073-运行时中立与Node仅作为开发工具链.md)。

## 决策

1. New Node-based platform tooling and independent Node products default to Node 26 Active LTS.
2. Existing Node 22/24 code is not bulk-upgraded by this ADR. Compatibility is tested before shared CI baselines change.
3. TypeScript 7.1.2 is the initial pinned TypeScript compiler baseline for new templates and pilots. Projects lock it in their own devDependencies and lockfiles; no global tsc, floating latest, or network-time npx latest.
4. TypeScript checking is an explicit required stage (tsc --noEmit or a validated equivalent). Node type stripping is only a runtime execution convenience and never counts as type checking.
5. ESM is the default module system. CommonJS remains an explicit compatibility boundary.
6. Node source may use native type stripping only for erasable TypeScript syntax and only where module resolution is compatible. Use a build tool when the project needs TSX, syntax transforms, asset bundling, or runtime-specific output.
7. Browser and Cloudflare Workers build pipelines remain target-specific. This ADR does not select one bundler for all targets; a separate compatibility pilot must validate browser and Workers builds.
8. Each independent product owns its toolchain dependencies and lockfile. The platform workspace does not become a hidden runtime or build dependency.
9. CI changes to Node 26 must be applied only after clean-checkout tests pass on the affected repository and final commit SHA.

## 后果

- The standalone project template pilot uses Node >=26 and TypeScript 7.1.2.
- Templates must include tsconfig, a local compiler dependency, typecheck command, and lockfile generation instructions.
- Existing MJS scripts may remain as thin bootstrap/build/server/check bridges.
- Existing MJS business logic is migrated by risk and responsibility, not by extension count.
- Platform root CI remains on its current version until the dedicated compatibility batch passes.

## Acceptance criteria

- A clean independent checkout installs the pinned compiler, runs strict typecheck, builds, tests, and starts.
- CI verifies the same commands against the final commit SHA.
- Node 26 compatibility is proven for the relevant tooling.
- Browser/Worker pipelines are validated separately before they become defaults.
