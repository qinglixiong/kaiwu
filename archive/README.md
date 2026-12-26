# Repository archive

> 状态：archived / historical source and evidence; not current platform architecture.

This directory contains legacy platform source snapshots, old layer-oriented implementation material, historical quality scripts, and migration evidence. It is not a current product template, platform runtime, or default AI context.

## Current authority

Use the current architecture and governance index under `platform/governance/architecture/`, current accepted ADRs, and current standards. In particular, ADR-0071/0073/0074/0075 define the present platform/product boundary, TypeScript source policy, validation model, and product structure policy.

## Consumer safety

Some prototype tooling still imports historical schemas or validators from `archive/legacy-platform/`. Do not delete or move those files until every source import, dynamic path, generator, test, template, CI workflow, and copied capability consumer has been migrated and verified. The root `package.json` 15/83 layer-code imports map is also a migration-period compatibility projection; do not add new consumers, and retire it only after each consumer is migrated and verified. Active consumer inventory is recorded in `platform/governance/evidence/文档全面审查与处置清单.md` and `tooling/shared/README.md`.

Historical contents are retained for traceability only. Never treat their directory codes, MJS-only assumptions, or fixed product layout as new-development requirements.
