---
name: absorb-external-assets
description: Assess and integrate external open-source or commercial assets as maintainable, portable Kaiwu capabilities.
when: The task proposes adopting, reimplementing, adapting, or replacing an external project or library as a reusable asset.
---

# External asset adoption and internalization

Treat an external project as a source of product behavior and capability evidence, not as code that can automatically be copied into the repository.

## Required checks
1. Identify the upstream project, exact version/commit, maintainer status, license, notices, and third-party dependencies.
2. Determine whether the asset should be a dependency, copied portable asset, adapter, service, template, or clean-room reimplementation.
3. Define the desired capability boundary and public contract before integrating.
4. Preserve provenance: source URL, version/commit, license, content digest, modifications, and update/exit path.
5. Separate domain/application policy from UI frameworks, storage, network, and vendor SDKs.
6. Preserve behavior with contract and regression tests; document intentional deviations.
7. Scan secrets, supply-chain risk, vulnerabilities, and license compatibility.
8. Define upgrade, replacement, data export, and uninstall strategy.

## Constraints
- Do not copy proprietary or incompatible-license code.
- Do not assume a public repository is license-free.
- Do not create a new abstraction/package unless its lifecycle or consumer value justifies it.
- Follow TypeScript-first / ESM-first policy for maintained new logic.
- Obtain explicit authorization before changing Kaiwu's license, product licensing, repository visibility, or incurring paid services.

## Output
Provide an adoption recommendation, provenance record, contract, implementation boundary, test evidence, license assessment, and maintenance/exit plan. Use the unified workflow for execution and acceptance.
