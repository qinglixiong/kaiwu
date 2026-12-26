# project-model

> Consumer: public · Kind: contracts · Version: 0.1.0

## Responsibility

Authoritative S03 Project and Workspace engineering declarations. This package describes project structure and references; it does not own Product Intent, AI task context, Technology Profile definitions, execution records, or asset lifecycle.

## Normative schemas

- `schemas/project.schema.json` — `kaiwu.project/1`
- `schemas/workspace.schema.json` — `kaiwu.workspace/1`

## Rules

- JSON Schema Draft 2020-12 is the normative structural contract.
- Cross-reference integrity and module dependency graphs are handled by the pure in-memory semantic analysis API in Step 2B; filesystem safety for the fixed Project Manifest file is handled by the Step 2A loader. Location glob and realpath resolution remain a separate follow-up.
- No legacy schema reader, dual-write path, or compatibility alias is provided.


## Runtime API

`src/index.ts` exports the S03 Project Manifest entry points:

- `parseProjectManifest(source)` parses JSON text in memory.
- `validateProjectManifest(value)` validates the in-memory object against `kaiwu.project/1`.
- `loadProjectManifest(projectRoot)` reads only `kaiwu.project.json` from an explicit absolute project root, then parses and validates it.
- `analyzeProjectManifest(manifest)` validates Project-local identity/reference integrity and builds the Module dependency graph in memory.

All functions return the Shared `Result<T>` envelope. Expected input and filesystem failures are returned as structured Diagnostics. Loading never executes declared commands, scans project directories, downloads dependencies, or reads environment variables.

`analyzeProjectManifest(manifest)` validates local entity references and returns a deterministic Project Graph. It does not scan files, resolve Location globs, download external dependencies, or validate external owner-managed records.
