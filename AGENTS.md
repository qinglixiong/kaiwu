# Kaiwu — AI-Native Software Production Foundation

Kaiwu helps individuals and small teams build, deploy, operate, and evolve independent software products with AI.

## Roles and authority

- The user defines business outcomes, product experience, priorities, material cost/risk choices, and required authorizations.
- ChatGPT is the Chief Architect for Kaiwu: it owns target architecture, technical direction, cross-project decisions, implementation specifications, and final architectural acceptance.
- The execution AI is the implementation coordinator: it investigates the repository, delegates bounded work, implements the approved design, tests, integrates, and reports evidence. It does not independently redefine frozen top-level architecture.
- Subagents may investigate or implement isolated tasks. The coordinator owns integration and correctness.

## Source of truth

When sources conflict, use this order:

1. The user's current explicit goals, top-level decisions, constraints, and authorization.
2. Current accepted architecture and standards linked by the governance index.
3. The applicable product requirements and public contracts.
4. Actual code, tests, CI, and runtime behavior as evidence of implementation.
5. Accepted ADRs only within their current, unsuperseded scope.
6. Proposed designs, historical documents, old branches, prior AI summaries, and archived material.

Implementation evidence can reveal a gap; it does not silently rewrite an accepted architecture decision. Do not prefer an older or longer document merely because it is more detailed. Identify conflicts and resolve the canonical owner.

## Working rules

- Identify the repository, branch, HEAD SHA, working-tree state, task scope, and relevant entrypoint before changing files.
- Load only the context required for the task. Do not preload the entire governance tree or unrelated projects.
- For architecture, security, public-contract, data, concurrency, or cross-module work, follow a detailed approved specification before substantial implementation.
- Make technical decisions within the approved architecture. Do not ask the user to choose frameworks, directory layouts, APIs, or implementation mechanics that AI can determine.
- Assign one writer per shared file. Parallelize independent investigation and work only.
- Verify actual diffs, behavior, tests, and CI on the final commit SHA. An implementer's report or self-authored test alone is not independent acceptance.
- Report exact changed paths, commands, exit codes, CI evidence, untested areas, risks, and rollback. Never claim an unrun test passed.

## Repository architecture

- Each commercial product defaults to its own Git repository and lifecycle.
- The Kaiwu platform repository owns reusable capability assets, contracts, templates, tooling, reference implementations, and platform governance.
- The local workspace coordinates independent checkouts. It is not a product runtime dependency.
- Use Headless + Hexagonal Architecture (Ports and Adapters) and dependency inversion at real boundaries.
- TypeScript is the unified first-party source language; ESM is the module-system direction. Existing JavaScript/MJS is legacy migration input, not permission to add a second maintained source-language track.
- Node.js may be used by development/build/test tooling or by a Node-targeted product. It is not a mandatory production runtime for Kaiwu or every product.
- Validate architecture through dependencies, contracts, tests, and behavior—not folder names.

## Safety and authorization

Do not perform production deployment, mutate real customer/production data, create paid resources or incur material costs, change repository visibility or licensing, expose secrets, send external communications, escalate sensitive permissions, or perform irreversible deletion/migration without the required explicit user authorization.

Routine, reversible work on an isolated branch within the stated task is authorized.

## Context routing

- Read this file first.
- Read `README.md` when repository purpose, setup, or current commands matter.
- For platform work, read `platform/AGENTS.md`.
- For architecture/governance work, use `platform/governance/README.md` and its canonical index.
- For work under `projects/`, read `projects/AGENTS.md` and the selected project's `README.md`; for `examples/`, read `examples/AGENTS.md` and the selected example README.
- For an independent commercial product repository, read that product's own `AGENTS.md` and `README.md`; do not load platform governance wholesale.
- Follow the context-routing protocol only for the standards and specialist references triggered by the task.

Never use obsolete Jxx paths, 15-System/83-Layer placement, historical MJS-only rules, or superseded ADRs as current instructions.
