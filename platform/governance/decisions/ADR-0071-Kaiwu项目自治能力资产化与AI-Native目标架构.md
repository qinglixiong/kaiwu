> **后续细化（2026-12-26）**：第一方源码与运行时边界以 ADR-0073 为准；风险/验证深度以 ADR-0074 为准；产品物理结构与准入门禁以 ADR-0075 为准。本文仍是平台/产品/工作区/能力资产的全局架构 owner，不应与这些专项决策重复解释。

# ADR-0071 — Kaiwu 项目自治、能力资产化与 AI-Native 软件生产架构

- Status: accepted
- Date: 2026-12-26
- Decider: Kaiwu Chief Architect
- 状态：accepted
- 日期：2026-12-26
- deciders：Kaiwu Chief Architect
- next_review_due：2027-06-26
- Supersedes: ADR-0065 and ADR-0069 as competing/proposed whole-repository target architecture baselines; ADR-0012/0013 where they make the platform repository's projects/ directory the default home for all runnable products; ADR-0044/0045/0046/0048 where they require 15-System/83-Layer physical organization, System facades, or layer-code project declarations. ADR-0007/0008/0016 are narrowed where their implementation assumes layer-code entrypoints or mandatory layer placement.
- Preserves: useful domain decisions and product contracts from earlier ADRs where they do not conflict with this target.
- Scope: Kaiwu platform repository, capability assets, independent product repositories, workspace coordination, and AI development lifecycle. Control Center is discussed only as an exploratory reference concept; this ADR does not approve it as a commercial product, production service, or committed roadmap item.
- Does not authorize: mass file moves, broad code rewrites, PR merges, production deployment, license/visibility changes, paid-resource creation, or irreversible data operations.

## 1. 背景

Kaiwu 的商业产品采用**独立产品**模式：每个商业产品拥有独立 Git 仓库、业务代码、数据、依赖、构建、测试、部署和生命周期；平台仓库中的 projects/ 只用于参考、演示和验证样板。

Kaiwu has accumulated several architecture generations: MJS-only implementation, 15 System / 83 Layer physical taxonomy, platform-wide imports-map, project templates, capability catalogs, and later proposals for project autonomy and AI development efficiency. These decisions were made at different stages and are not a coherent single target. The current platform is early-stage; many project folders are examples or architectural probes rather than mature products.

The goal is not to preserve every historical structure. The goal is a small, high-quality production foundation that lets AI and small teams build, deploy, operate, and evolve multiple independent products with low marginal cost.

## 考虑过的选项

- 保留 15-System / 83-Layer 固定目录：拒绝。它把历史物理布局当作未来架构，增加 AI 上下文和迁移成本，并不能证明依赖方向。
- 所有产品继续放在 platform 仓库：拒绝。它混合产品生命周期与平台资产，导致独立构建、权限、数据和发布边界不清。
- 所有能力都做成 npm package 或中心运行时：拒绝。小型能力不一定需要独立发布/运行时，复制安装或模板可能更低成本且更可移植。
- 全部拆成微服务或 package-per-module：拒绝。没有真实消费者、部署独立性或共享生命周期价值时属于过度工程。
- 本 ADR 选择：独立产品 + 按需消费可移植能力资产 + 稳定契约 + 真实边界上的 ports/adapters。

## 2. 决策：Product-first architecture

1. A product is the primary unit of value, ownership, and lifecycle.
2. Each product defaults to one independent Git repository, with its own code, business domain, data, environments, deployment, release, CI, and operations.
3. Products are not required to depend on the Kaiwu platform at runtime.
4. Platform capabilities are optional assets selected by each product according to actual needs.
5. A product may copy-install a portable capability with provenance, version, contract, compatibility declaration, upgrade diff, and uninstall/exit procedure; or consume a stable package/service contract when shared lifecycle value justifies it.
6. A product must build, typecheck, test, start, and deploy from its own checkout without relying on workspace paths or private platform source paths.

## 3. Platform architecture

The platform repository owns:
- capability source assets and public contracts;
- product templates and generators;
- development and migration tooling;
- experimental reference implementations and architecture probes, whose presence does not establish product maturity or roadmap approval;
- public catalog/documentation projections;
- architecture decisions, standards, and verification assets.

The platform is not a mandatory monolithic runtime, universal package, or central application that every product must use.

Capabilities are organized by responsibility and public contract, not by fixed System/Layer counts. A capability may be a small portable folder, a package, a service, or a template, depending on actual consumer and lifecycle requirements. Do not introduce package boundaries solely for aesthetic consistency.

## 4. Architecture style

- Headless core: domain and application logic are independent of UI frameworks and concrete infrastructure.
- Hexagonal architecture / ports and adapters: define ports at genuine external boundaries; adapters implement those ports.
- Dependency inversion: core policy does not import infrastructure or presentation.
- Contract-first: stable public interactions are defined by machine-readable schemas/contracts.
- ESM-first, TypeScript-first: see ADR-0070.
- AHA: avoid premature abstractions; duplication is acceptable when it is cheaper and clearer than a false shared abstraction.
- Runtime-agnostic assets where practical, but do not pretend browser, Node, Worker, database, and provider APIs are identical. Isolate environment-specific code behind adapters.
- Architecture is validated through import/dependency graphs, contract tests, and runtime behavior—not folder names.

## 5. Product and platform boundary

Allowed dependency direction:
- product -> selected portable capability/public package/public service contract;
- platform tooling -> platform source and declared project contracts;
- platform reference product -> public platform capabilities only where deliberately selected.

Forbidden:
- product runtime -> workspace root paths;
- product runtime -> private platform source paths;
- platform core -> product source;
- capability consumer -> another capability's private internal files;
- domain/application core -> concrete vendor SDKs or UI frameworks.

Composition roots are the only place where concrete adapters are assembled. They do not contain business rules.

## 6. Workspace

The local workspace is a coordination convenience, not a repository or runtime boundary:

    kaiwu-workspace/
      workspace.config.json
      platform/       # independent platform checkout
      products/
        product-a/    # independent product checkout
        product-b/
      tooling/

The workspace may register repositories, show Git state, switch projects, and coordinate local development. Products remain portable when copied or cloned elsewhere. No product may assume the above exact relative paths.

## 7. Control Center concept boundary

Control Center is an exploratory architecture concept that may be represented by an early-stage reference project or prototype. Its presence in this ADR does **not** establish an approved commercial product direction, a mature independently deployable product, a production service, or a committed implementation roadmap. The current `projects/` and `examples/` trees remain early-stage reference, demonstration, migration, and architecture-validation material unless a separate explicit decision says otherwise.

Potential areas for future exploration include project/repository registration, workspace coordination, provider configuration, credential references, usage/cost visibility, audit history, and backup/restore. These are candidate capabilities only, not an approved scope. Any decision to productize them requires a separate product brief, user/business prioritization, security and data-boundary design, cost assessment, and explicit architecture decision. No product or platform runtime may depend on Control Center.

## 8. AI-native operating model

- User supplies business intent, desired outcome, product experience, priorities, and material risk/cost decisions.
- AI performs technical discovery, architecture, coding, testing, integration, deployment preparation, and maintenance.
- APIs and workflows expose machine-readable operation descriptions, parameters, permissions, risk, side effects, and verification methods.
- AI can discover, preview, request authorization, execute permitted operations, and verify outcomes.
- MCP, CLI, SDK, UI, and automation are adapters to the same domain use cases and authorization rules, not separate business logic.
- High-risk operations support dry-run/preview and explicit authorization.

## 9. Cost and operations

Optimize total cost: model inference, context loading, tool calls, build/test time, runtime resources, provider fees, maintenance, and rework.

Prefer algorithms, data structures, query/index design, caching, batching, static generation, demand-driven computation, and resource lifecycle management before increasing infrastructure. Free tiers are useful starting points, not guarantees. Include quota monitoring, cost alerts, rate limits, graceful degradation, export, and migration paths where relevant.

Never sacrifice security, correctness, data integrity, or reliability to remain on a free tier.

## 10. Historical 15-System / 83-Layer model

The existing taxonomy is a legacy inventory and migration aid only. It is not the target architecture and must not constrain new code, module naming, imports, project templates, or directory creation.

- Do not create new layers or System entries merely to place new code.
- Existing code may remain in place until consumer and dependency evidence supports a move.
- Keep, merge, split, move, retire, or archive each old module based on responsibility, consumers, import graph, dynamic references, tests, and operational ownership.
- Existing catalog/import aliases/generators/gates must be migrated in dependency order. They must not silently reimpose the old taxonomy.
- A transitional compatibility view may be retained only with an explicit owner, expiry/exit condition, and no authority over new architecture.

## 11. Directory policy

Directory structure reflects bounded responsibilities and deployment units, not a universal fixed-depth taxonomy.

Platform capability example:

    capability/
      README.md
      manifest.json
      contracts/       # only if externally consumed
      src/
        domain/        # only if useful
        application/
        ports/
        adapters/
      tests/
      examples/

Independent product example:

    product/
      AGENTS.md
      README.md
      package.json
      src/             # small single application may stay flat
      apps/            # only for multiple apps
      services/        # only for multiple independently deployed services
      contracts/
      migrations/
      tests/
      scripts/
      docs/
      .github/workflows/

No empty mandatory directories. No mandatory monorepo, microservices, DDD folder set, or package-per-module. The simplest structure that preserves clear ownership and testability is preferred.

## 12. Migration policy

1. Freeze policy and target boundaries first.
2. Inventory real source, entrypoints, consumers, generators, contracts, tests, and CI.
3. Stop new work from expanding obsolete conventions.
4. Migrate shared contracts and generators before mass consumer changes.
5. Migrate one bounded capability/product slice at a time.
6. Preserve compatibility where needed; use adapters or temporary aliases with removal conditions.
7. Each batch includes behavior baseline, typecheck, focused tests, integration tests, CI at final SHA, and rollback.
8. Delete old structures only after all static/dynamic consumers and external dependencies are accounted for.
9. No mass rename, mass move, or broad rewrite without an independently reviewed migration specification.

## 13. 后果与必须跟进事项

- ADR-0065 and ADR-0069 no longer compete as target baselines.
- ADR-0044/0045 physical taxonomy constraints are historical; their useful catalog/metadata ideas may be retained as a capability catalog after redesign.
- Imports-map must evolve from layer-code aliases to explicit capability public entrypoints and contracts.
- Project scaffolds must default to TypeScript source with real typecheck; MJS may remain thin build/CLI/server bridge code.
- The rule inventory, templates, skills, context routing, generators, and CI must be audited and aligned.
- Control Center requires a separate detailed architecture and security design before implementation.
- Existing PRs must be independently checked against this architecture before merge; this ADR does not automatically authorize or approve them.

## 14. Acceptance criteria

This ADR is the target architecture decision. The repository is not considered migrated until:
- no active entrypoint treats 15/83 or MJS-only as mandatory;
- product autonomy is proven from a clean independent checkout;
- capability contracts and public entrypoints are explicit;
- real dependency graphs demonstrate dependency direction;
- templates and generators produce the new architecture;
- gates enforce only current invariants;
- CI tests the relevant suites on the final commit SHA;
- migration batches have behavior, rollback, and independent review evidence.
