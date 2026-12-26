# project-model

> Consumer: public · Kind: contracts · Version: 0.1.0

## Responsibility

Authoritative S03 Project and Workspace engineering declarations. This package describes project structure and references; it does not own Product Intent, AI task context, Technology Profile definitions, execution records, or asset lifecycle.

## Normative schemas

- `schemas/project.schema.json` — `kaiwu.project/1`
- `schemas/workspace.schema.json` — `kaiwu.workspace/1`

## Rules

- JSON Schema Draft 2020-12 is the normative structural contract.
- Cross-reference integrity and module dependency graphs are handled by the pure in-memory semantic analysis API in Step 2B. Step 2A loads only the fixed Project Manifest file; Step 2C resolves declared Locations against the filesystem through an explicit, bounded, read-only API.
- No legacy schema reader, dual-write path, or compatibility alias is provided.


## Runtime API

`src/index.ts` exports the S03 Project Manifest entry points:

- `parseProjectManifest(source)` parses JSON text in memory.
- `validateProjectManifest(value)` validates the in-memory object against `kaiwu.project/1`.
- `loadProjectManifest(projectRoot)` reads only `kaiwu.project.json` from an explicit absolute project root, then parses and validates it.
- `analyzeProjectManifest(manifest)` validates Project-local identity/reference integrity and builds the Module dependency graph in memory.

All functions return the Shared `Result<T>` envelope. Expected input and filesystem failures are returned as structured Diagnostics. Loading never executes declared commands, scans project directories, downloads dependencies, or reads environment variables.

`analyzeProjectManifest(manifest)` validates local entity references and returns a deterministic Project Graph. It does not scan files, download external dependencies, or validate external owner-managed records.

- `resolveProjectLocations(projectRoot, manifest, budget, options?)` resolves each declared Location, validates Module entrypoints, and maps SourcePolicy language declarations to files. `options.excludedProjectRoots` accepts other explicitly declared Project roots from the containing Workspace; nested roots are normalized by realpath and excluded from parent asset ownership.

The Location Resolver requires an explicit absolute root and caller-supplied maxFiles/maxEntries/maxDepth/maxBytes budget. It does not discover Projects from directory names; callers pass the other declared Project roots explicitly. A Location rooted inside an excluded Project fails with `LOCATION_EXCLUDED_ROOT`. It applies the portable Glob subset defined in the architecture specification, checks lexical and realpath containment, rejects symlink escape/cycles and case-colliding entries, and returns deterministic immutable file metadata. It never reads file contents, executes commands, reads environment variables, or downloads dependencies. Optional missing Locations are represented with an explicit `missing` status and warning; inaccessible optional Locations use `unavailable` status. Budget exhaustion and security violations fail without returning partial results.


Workspace Manifest parsing and membership analysis are exposed through `parseWorkspaceManifest`, `validateWorkspaceManifest`, and `analyzeWorkspaceManifest`. Member-scoped diagnostics use the exact `/members/<index>/...` pointer and the corresponding `memberId` as Shared Diagnostic `subjectRef`; Project Manifest structural/semantic diagnostics use `projectId`. Workspace membership paths always identify the owning Project root relative to the Workspace root; an Engineering Package member selects a Package within that Project and does not reinterpret the path as a package directory. Filesystem resolution and cross-Project graph assembly are implemented by `resolveWorkspace(workspaceRoot, budget)`. It reads only the fixed `kaiwu.workspace.json` and each unique member Project's `kaiwu.project.json`, resolves member paths within the Workspace root, validates Project/Package identities, and returns a deterministic immutable Workspace Module Graph. Workspace paths always identify Project roots, including Package members. External Project dependencies remain external; no repository is cloned and no Git checkout state is queried. The caller must provide explicit member, project, path-entry and total-manifest-byte budgets.
