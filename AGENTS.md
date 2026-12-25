# Kaiwu — AI-Native Software Production Foundation

Kaiwu is a software production foundation for building, deploying, operating, and evolving independent products with AI assistance.

## Operating principles

- The user defines business outcomes, product experience, priorities, and material risk/cost decisions.
- AI owns technical investigation, architecture, implementation, testing, integration, deployment preparation, and maintenance.
- TypeScript-first, ESM-first, contract-first. MJS is allowed for small stable scripts, bootstrap/configuration, ecosystem-required files, generated or third-party code, compatibility layers, and thin runtime bridges; it is not the default language for maintained application logic.
- Headless core and ports-and-adapters boundaries are verified through actual dependency graphs and tests, not directory names.
- Each product is an independent repository and lifecycle. The workspace is only a local coordination surface.
- Prefer portable assets and explicit contracts; avoid vendor lock-in and unnecessary packages.
- Optimize total delivery cost and runtime resource efficiency without sacrificing correctness, security, data integrity, or reliability.
- Build only what real product needs justify. Historical structures are evidence, not permanent architecture.

## Authority and status

1. The user's current business goal, constraints, and explicit authorization.
2. Accepted architecture decisions and standards in platform/governance, as listed in the canonical governance index (`platform/governance/architecture/架构与治理索引.md`).
3. The applicable product requirements and public contracts.
4. Executable tests, CI, and observed runtime behavior as evidence of implementation.
5. Proposed designs are plans, not effective policy until accepted.
6. Historical documents, old directory layouts, prior AI summaries, and old commits are context only; they do not override current accepted decisions.

When documents conflict, do not silently choose the older or more detailed text. Identify the conflict, follow the highest accepted authority, and record the resolution in the canonical decision/standard.

## How to work

- Start by identifying the repository, current branch/HEAD, working-tree state, task scope, and applicable project entrypoint.
- Load only the smallest relevant context. Do not read the entire governance tree by default.
- For low-risk, reversible tasks, investigate and implement directly.
- For cross-module, public-contract, security, concurrency, data, or architecture changes, write or follow a detailed implementation specification before implementation.
- Do not ask the user to approve technical choices that AI can decide. Ask only for business trade-offs, material cost commitments, production/real-account effects, sensitive permission changes, or irreversible actions.
- Execute AI may use subagents. The coordinating agent owns integration, conflict resolution, tests, and delivery; shared files have one writer at a time.
- Never treat an implementer's report or self-authored tests as independent acceptance. Verify the actual diff, behavior, test coverage, and CI at the final commit SHA.
- Report facts, commands, exit codes, CI links, untested areas, risks, and rollback. Do not claim success without evidence.

## Safety and authorization boundary

Do not perform production deployment, mutate real customer/production data, create paid resources, incur material costs, change repository visibility/licensing, expose secrets, send external communications, or perform irreversible deletion/migration without the required explicit user authorization.

Routine work on isolated branches, documentation, tests, and reversible code changes is authorized when it is within the user's stated task.

## Context routing

- Read README.md for repository purpose and current entrypoints.
- Read platform/AGENTS.md only for platform-repository work.
- Read the canonical architecture/standards index under platform/governance/J02_docs when the task changes architecture or governance.
- Read the relevant project AGENTS.md for product work; do not load platform governance wholesale.
- Read only the specific standard, ADR, contract, code, and tests relevant to the task.
- If an entrypoint points to superseded policy, follow its replacement and fix the stale pointer as part of governance maintenance.

## Repository facts

Do not assume historical absolute local paths, ports, project lists, System/Layer counts, or commands remain true. Discover current values from tracked configuration and executable scripts.
