# Kaiwu Platform — AI Entry and Responsibility Map

Kaiwu platform provides reusable, portable software capabilities and the assets/tooling needed to create independent products. It is not a monolithic runtime dependency for every product.

## Current architectural direction

- TypeScript-first, ESM-first, contract-first.
- Headless business/application logic with ports-and-adapters at real dependency boundaries.
- Product autonomy: each product owns its business code, data, deployment, lifecycle, and release.
- Platform capabilities are consumed through documented public contracts or provenance-tracked portable assets.
- AI is the primary technical operator; humans own business intent and material authorization.
- Efficiency means less context, less duplication, fewer unnecessary gates, and lower total cost while preserving correctness and safety.

## Important distinction

The historical 15-System / 83-Layer inventory is not the target architecture and is not a mandatory destination for new code. Existing folders, layer codes, catalogs, import aliases, generated cards, and rules are migration inputs to be audited. Do not create new modules merely to fit that taxonomy. Do not move or delete existing modules until consumers, dynamic references, generated outputs, tests, and rollback have been checked.

MJS is not the default application language. Use TypeScript for maintained domain, application, adapter, contract integration, security, concurrency, and product logic. MJS may remain for small stable scripts, bootstrap/configuration, ecosystem-required files, generated/third-party code, compatibility layers, or thin runtime bridges. See ADR-0070 for accepted language policy and ADR-0072 for the accepted Node/TypeScript baseline. See ADR-0071 and TypeScript优先语言体系与目录模块边界目标标准.md for the accepted target architecture, module boundaries, directory responsibilities, and migration policy. 架构与模块边界标准.md is an archived migration note, not a current standard. Do not perform blind mass conversion.

## Platform task context

For platform work, load only what the task needs:
- Architecture or governance change: canonical architecture index, relevant accepted standards, ADRs, and governance ownership records.
- Capability change: capability README/manifest/public contract, implementation, consumers, and tests.
- Template/tooling change: template source, generator, generated fixtures, and clean-checkout tests.
- CI/gate change: workflow, invoked scripts, affected tests, and actual PR workflow run.
- Product registration/public catalog: registration contracts, trust-boundary policy, projection builder, and publication tests.

Do not load the historical layer archive, all old layer cards, or all skills by default. Follow actual dependency and consumer evidence.

## Module design rules

- Domain rules must not depend on frameworks, storage SDKs, network clients, or UI.
- Application use cases depend on domain and ports, not concrete providers.
- Adapters implement ports and isolate vendor/runtime APIs.
- Presentation invokes public application/headless use cases; it does not bypass them to mutate persistence.
- Composition roots wire concrete adapters and contain no business rules.
- Cross-capability consumers use public entrypoints/contracts, not private file paths.
- Verify these rules using import/dependency graph analysis and focused tests. Directory names alone do not prove compliance.

## Product creation

- New independent products use platform/tools/create-product.mjs and an explicit output path outside this repository.
- The generated product owns its package manifest, TypeScript compiler dependency, lockfile, contracts, tests, and lifecycle.
- The legacy archive/legacy-platform/quality/J06_scripts/脚本/新建项目.mjs command creates in-repository reference/validation projects only. It is not the commercial product golden path.
- Never create a new commercial product under platform/projects merely because the legacy scaffold does so.

## Project and workspace boundaries

- One product per repository by default.
- A product must build, typecheck, test, start, and deploy from its own checkout.
- The workspace coordinates independent checkouts; products must not require the workspace path at runtime.
- The platform repository owns capability sources, contracts, templates, tooling, and platform documentation—not all active commercial product code.

## Working and authorization

AI should investigate, decide technical details, implement, test, and report without asking the user to manage technical steps. Pause only for unclear business intent, material cost/risk decisions, production/real-account changes, sensitive permission changes, or irreversible actions.

The root AGENTS.md defines repository-wide safety and collaboration rules. The canonical governance index identifies accepted standards and current decisions. Historical documents must be clearly marked historical or superseded.
