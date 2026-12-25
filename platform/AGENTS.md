# Kaiwu Platform — AI Entry

This repository contains the Kaiwu platform's reusable capabilities, public contracts, templates, development tools, reference implementations, and governance. It is not a monolithic runtime that every product must use.

## Current architecture

- Products are independent repositories and own their code, data, dependencies, deployment, release, and operations.
- Platform capabilities are optional, versioned assets consumed through public contracts, portable source assets, packages, templates, or service contracts as appropriate.
- Use Headless + Hexagonal Architecture (Ports and Adapters), dependency inversion, and contract-first boundaries.
- Domain and application policy must not import UI frameworks, storage SDKs, network clients, or vendor-specific APIs.
- Adapters implement ports and isolate provider/runtime-specific behavior.
- Composition roots assemble concrete adapters; they do not contain business rules.
- TypeScript is the unified first-party source language; ESM is the module-system direction.
- Node.js may support development/build/test tooling or a Node-targeted product. It is not a mandatory production runtime for the platform or all products.
- Product structure is selected by actual business/module/runtime boundaries under ADR-0075; no universal fixed directory/depth/file-count rule.
- Historical 15-System/83-Layer directories are migration inputs only, not a structure for new code.

## Platform task routing

- **Architecture/governance:** read `platform/governance/README.md`, the canonical architecture index, and only the relevant accepted decisions and standards.
- **Capability asset:** read that capability's README, manifest, public contract, implementation, consumers, and tests.
- **Template/product generator:** first read `platform/tools/README.md` and `platform/tools/templates/standalone/README.md`; trace template source → generator → generated project → clean-checkout tests. The current generator/template is transitional (first-party MJS entrypoints/tests and legacy `project-gate` 0.1.2); do not describe it as fully ADR-0073/0075 compliant or use it as the final production starter until the coordinated migration is verified.
- **Workspace tooling:** inspect workspace contract, CLI, independent checkout behavior, and workspace tests.
- **CI or quality gate:** trace workflow → invoked script → rule/source → affected tests → workflow run on the final SHA.
- **Public catalog/registration:** inspect the current trust-boundary contract, domain model, adapters, projection builder, and tests; distinguish simulator evidence from production integration.
- **Design-system work:** load the design-system Skill and the relevant component/shell/token contract only when the task actually concerns reusable UI capability.

Do not load all ADRs, Skills, legacy archives, or projects by default.

## Module and capability boundaries

1. Domain owns business vocabulary, invariants, and pure policy.
2. Application owns use-case orchestration, authorization decisions, and transaction boundaries through ports.
3. Ports describe required external capabilities.
4. Adapters implement ports for concrete providers and runtimes.
5. Delivery translates HTTP, CLI, events, browser, or other entry protocols.
6. Public capability entrypoints define supported consumer APIs. Consumers must not import private implementation paths.
7. Product-local logic remains in the product unless multiple real consumers justify promotion to a platform capability.

Use the smallest abstraction that protects a real boundary. Do not create packages, registries, adapters, or universal frameworks solely for visual consistency.

## TypeScript and runtime policy

- New first-party maintained source belongs in TypeScript. Do not introduce new hand-written first-party JS/MJS source as a parallel language track.
- Existing JS/MJS remains migration input until its consumers, behavior, tests, build, and runtime are safely migrated.
- Third-party-required native configuration, generated artifacts, and external/vendor code may retain their required formats.
- TypeScript must be statically type-checked; runtime type stripping is not type checking.
- Keep production runtime dependencies separate from build/test/tooling dependencies.
- Do not assume Cloudflare Workers provide the full Node.js API. Verify each runtime-specific dependency and API.

## Product and workspace boundaries

- New commercial products must live outside this repository in independent repositories. The current generator exists but is transitional; use it for real product creation only after its TypeScript-first template and ADR-0075 admission migration are complete and verified. Until then, do not present it as a fully compliant production generator.
- `projects/` contains reference, demo, and architecture-validation projects unless a specific accepted decision says otherwise.
- The current `platform/governance/standards/准入定义.json` is transitional legacy enforcement; its fixed directories, MJS entrypoints, depth and file/line limits are superseded by ADR-0075. The checker and copied gate still need coordinated migration.
- The workspace coordinates independent repository checkouts; products must run without workspace-relative or private platform paths.
- Product-owned requirements, data models, operations manuals, and business decisions belong in the product repository.

## Validation and safety

Use focused checks for local changes, affected integration checks for cross-module changes, and full verification only for milestones, major migrations, security, or release acceptance.

Never weaken assertions, skip required CI, or claim unrun checks passed. Do not deploy, mutate production data, create paid resources, change licensing/visibility, expose secrets, or perform irreversible external operations without required authorization.
