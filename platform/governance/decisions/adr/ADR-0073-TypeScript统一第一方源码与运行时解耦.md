# ADR-0073 — TypeScript 统一第一方源码与运行时解耦

- Status: accepted
- Date: 2026-12-26
- Decider: Kaiwu Chief Architect
- Scope: Kaiwu platform, platform tooling, first-party tests and scripts, templates, and default engineering policy for independent products.
- Supersedes: ADR-0070 only where it permits new maintained first-party hand-written JavaScript/MJS source as an ongoing exception.
- Clarifies: ADR-0071 and ADR-0072. ADR-0072 remains a scoped baseline for Node-based tooling and Node-targeted products; it does not define a universal production runtime.
- Does not authorize: blind extension renames, mass conversion without consumer analysis, or changing a product's runtime without compatibility validation.

## Context

Kaiwu has explicitly selected TypeScript as its unified first-party source language. A TypeScript-first policy that still permits new first-party MJS scripts, tests, tooling, and business modules creates a permanent dual-source-language system. This weakens type safety, AI code navigation, refactoring, and long-term maintenance.

At the same time, TypeScript is not a runtime. TypeScript source is type-checked and then compiled/transformed to JavaScript, which executes in the selected environment. The runtime used by a compiler, test runner, or package manager is not automatically the production runtime of the product.

## Decision

1. **TypeScript is the single first-party maintained source language.** This applies to domain, application, ports, adapters, delivery code, platform tools, CLI implementation, build/test automation, tests, templates, and maintained product logic.
2. **Do not add new hand-written first-party JavaScript or MJS source.** New maintained implementation logic and scripts must be authored in TypeScript. A JavaScript/MJS file required as a third-party tool's native configuration format is an explicit tooling-format exception, not a second implementation language.
3. **Allowed non-TypeScript files are limited to real format boundaries:** JSON/YAML/TOML and other data/configuration formats; third-party or vendored source that is not maintained as Kaiwu first-party code; generated JavaScript/build artifacts; and files that an external ecosystem explicitly requires in its native format. The reason for an exception must be evident from the file's role.
4. **Existing first-party JS/MJS is legacy migration input.** Do not mechanically rename files. Inventory actual consumers, dynamic imports, command entrypoints, build behavior, runtime APIs, tests, and CI. Migrate by responsibility, change frequency, risk, and benefit. After migration, remove obsolete wrappers and duplicate implementations.
5. **ESM is the default module system.** CommonJS is permitted only at a documented compatibility boundary required by an external tool or dependency.
6. **Type checking is mandatory and distinct from execution.** Every maintained TypeScript project must run a real static type check (for example, a pinned compiler with `--noEmit` or a validated equivalent). Node's native type stripping or a runtime that executes TypeScript does not count as type checking.
7. **Runtime is selected independently from source language.** A TypeScript product may target Node.js, Cloudflare Workers, browser, Deno, Bun, or another supported JavaScript environment. Domain and application code should use portable language/platform features; environment-specific APIs belong behind explicit adapters and composition roots.
8. **Node.js is not a universal production requirement.** Node may be used by TypeScript compilers, package managers, test runners, build tools, or a Node-targeted product. These are toolchain or product-specific runtime dependencies, not a requirement that all Kaiwu products run on Node.
9. **Node 26 / TypeScript 7.1.2 baseline remains scoped.** ADR-0072 applies only to new Node-based Kaiwu tooling and Node-targeted product templates after clean-checkout compatibility validation. It does not force Node on Workers/browser products and does not require an immediate whole-repository upgrade.
10. **No runtime compatibility is assumed.** Cloudflare Workers do not provide the full Node.js API. Every dependency and API must be verified against the actual target runtime.

## Consequences

- New first-party source, scripts, tests, and tooling are TypeScript.
- Existing MJS entrypoints and business logic remain until safely migrated; they must not be treated as the desired long-term source model.
- Toolchain configuration must distinguish compiler, package manager, test runner, build tool, development runtime, and product runtime.
- Templates, generators, CI, AGENTS, Skills, and documentation must not introduce new first-party MJS source.
- Runtime portability is achieved through explicit boundaries and target-specific adapters, not by pretending all JavaScript runtimes are identical.

## Migration and acceptance

A migration batch must include:
- consumer and dynamic-reference inventory;
- before/after behavior baseline;
- TypeScript strict type checking;
- updated import paths and package exports;
- unit, contract, and integration tests appropriate to the change;
- clean-checkout build/test/start validation;
- CI on the final commit SHA;
- removal of obsolete duplicate entrypoints;
- rollback plan.

This ADR establishes the language policy. It does not claim that the repository's historical MJS migration is complete.
