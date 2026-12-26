# project-model

> Consumer: public · Kind: contracts · Version: 0.1.0

## Responsibility

Authoritative S03 Project and Workspace engineering declarations. This package describes project structure and references; it does not own Product Intent, AI task context, Technology Profile definitions, execution records, or asset lifecycle.

## Normative schemas

- `schemas/project.schema.json` — `kaiwu.project/1`
- `schemas/workspace.schema.json` — `kaiwu.workspace/1`

## Rules

- JSON Schema Draft 2020-12 is the normative structural contract.
- Cross-reference integrity, dependency graphs, source-language mapping, path safety, and filesystem resolution are semantic/runtime validation responsibilities implemented in Step 2.
- No legacy schema reader, dual-write path, or compatibility alias is provided.
