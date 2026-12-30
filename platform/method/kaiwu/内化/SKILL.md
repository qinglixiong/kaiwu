---
name: absorb-external-assets
description: Assess, adopt, adapt, reimplement, or retire external open-source and commercial assets using evidence-based architecture, supply-chain, licensing, and exit boundaries.
when: A task proposes adopting, copying, wrapping, reimplementing, replacing, or distributing an external project, library, component, template, or service.
---

# External asset adoption

An external asset is a potential source of capability, not permission to copy code or a reason to build a generic abstraction. Choose the smallest integration that meets the product goal and remains maintainable and reversible.

## Canonical reference

Load [外部资产评估与接入](references/外部资产评估与接入.md) for the detailed evaluation, licensing, architecture, equivalence, migration, and exit procedure. Also load [法律与许可](../../../governance/standards/法律与许可.md) and only the relevant capability standard.

## Core responsibilities

- Identify the exact upstream source, version/commit, maintainers, license, notices, dependencies, vulnerabilities, and supply-chain risks.
- Decide between direct dependency, adapter/ACL, copied asset, independent implementation, replacement, or rejection.
- Define the capability boundary, public contract, TypeScript/ESM implementation boundary, and actual consumers.
- Preserve provenance, content integrity, license obligations, upgrade path, rollback, and safe exit.
- Test the behavior that the product actually needs; require strict equivalence only when preserving existing behavior is an explicit product requirement.
- Never represent a simulator, mock, document, or unverified prototype as a production integration.

## Constraints

- Do not copy proprietary, confidential, or incompatible-license material.
- Do not claim that changing language, directory, repository, or implementation style automatically removes license or IP obligations.
- Do not introduce new first-party hand-written JS/MJS; follow ADR-0073.
- Do not force a framework, UI system, provider, runtime, or abstraction onto unrelated products.
- Do not ask the user to decide technical mechanics. Pause only for real business ambiguity, material legal/cost risk, or required authorization.
- Follow the unified AI workflow; this Skill does not create a separate approval lifecycle.

## Deliverable

Provide a recommendation, exact provenance and licensing assessment, contract and dependency boundary, implementation/test evidence, known differences, maintenance owner, upgrade/rollback plan, and exit conditions.
