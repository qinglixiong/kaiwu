# capability-contract

> Consumer: public · Kind: contracts · Version: 0.1.0

## Responsibility

Authoritative S04 semantic contracts for reusable capabilities and data-only conformance vectors. This package does not own implementation code, framework bindings, runtime adapters, provider adapters, process isolation, or evidence storage.

## Normative schemas

- `schemas/capability-contract.schema.json` — `kaiwu.capability-contract/1`
- `schemas/conformance-suite.schema.json` — `kaiwu.conformance-suite/1`

## Rules

- JSON Schema Draft 2020-12 is the normative structural contract.
- Cross-reference integrity, state-machine reachability, idempotency/effect consistency, version-diff classification, and normalized conformance comparison are semantic validation responsibilities implemented in Step 3.
- Conformance vectors contain data only; arbitrary executable assertions are forbidden.
- S13 owns isolated execution and immutable evidence persistence.
- No legacy contract reader, dual-write path, or compatibility alias is provided.

## Runtime API (Step 3)

`src/index.ts` exports pure in-memory entry points over the normative schemas. None of them executes implementation code, starts a process, reads the environment or the clock, fetches a `schemaRef` over the network, or persists evidence.

- `parseCapabilityContract(source)` / `parseConformanceSuite(source)` parse JSON text and report `INVALID_CAPABILITY_JSON` / `INVALID_CONFORMANCE_SUITE_JSON` without echoing the source text.
- `validateCapabilityContract(value)` / `validateConformanceSuite(value)` validate against `kaiwu.capability-contract/1` / `kaiwu.conformance-suite/1` with the shared Ajv 2020 registry, reporting `INVALID_CAPABILITY_SCHEMA` / `INVALID_CONFORMANCE_SUITE_SCHEMA` with a JSON Pointer per Ajv error, sorted by `pointer` → `code` → `message`.
- `analyzeCapabilityContract(contract)` returns a sorted, deeply frozen `CapabilityContractIndex` and collects every recoverable problem instead of stopping at the first one. It checks identifier uniqueness per collection (`DUPLICATE_CONTRACT_ID`), cross-reference integrity (`UNKNOWN_ERROR_REF`, `UNKNOWN_EFFECT_REF`, `UNKNOWN_EVENT_REF`, `UNKNOWN_STATE_REF`, `UNKNOWN_OPERATION_REF`), local-only schema references (`NON_LOCAL_SCHEMA_REF` for anything not starting with `#/`), `stateModel.initial` existence and unreachable states, invariant scope targets (`INVARIANT_SCOPE_WITHOUT_TARGET`), retry/idempotency consistency, and portability determinism.
- `classifyContractDiff(previous, next)` returns an advisory SemVer suggestion — `{ classification, advisory: true, reasons }` — for the same `capabilityId` only (`DIFF_CAPABILITY_MISMATCH` otherwise). Removals and behaviour changes are `major`; additions are `minor`; descriptive-only changes are `patch`; the overall classification is the strictest reason and reasons are sorted `major` → `minor` → `patch`. It never replaces architecture approval.
- `validateSuiteAgainstContract(contract, suite)` checks capability identity and contract version (`SUITE_CAPABILITY_MISMATCH`, `SUITE_CONTRACT_VERSION_MISMATCH`), case id uniqueness (`DUPLICATE_CONFORMANCE_CASE_ID`), and every data-only suite reference (`UNKNOWN_OPERATION_REF`, `UNKNOWN_STATE_REF`, `UNKNOWN_ERROR_REF`, `UNKNOWN_EVENT_REF`, `UNKNOWN_EFFECT_REF`), plus contract-side references back into the suite (`UNKNOWN_CONFORMANCE_CASE`). A `stateModel.kind` of `none` combined with declared states reports `UNEXPECTED_INITIAL_STATE` / `UNEXPECTED_FINAL_STATE`.
- `evaluateConformanceCase(expectedCase, actualResult)` compares a data-only actual result with the case expectation under its `comparisonProfile` (object key order ignored, array order preserved, exact numbers, absent distinct from `null`) and reports the first difference pointer (`CONFORMANCE_OUTPUT_MISMATCH`, `CONFORMANCE_ERROR_CODE_MISMATCH`, `CONFORMANCE_UNEXPECTED_OUTPUT`, `CONFORMANCE_FINAL_STATE_MISMATCH`, `CONFORMANCE_EVENTS_MISMATCH`, `CONFORMANCE_EVENT_PAYLOAD_MISMATCH`, `CONFORMANCE_EFFECTS_MISMATCH`). No assertion code is executed.

### Severity grading

`error` blocks the operation and makes the `Result` fail; `warning` is recorded but does not fail it.

- `error`: every structural, uniqueness, dangling-reference, non-local `schemaRef`, `initial` and invariant-scope problem, `RETRYABLE_STATE_CHANGING_ERROR`, `PORTABILITY_DETERMINISM_CONFLICT`, and every suite/conformance mismatch listed above.
- `warning`: `UNREACHABLE_STATE` (a state that no transition reaches from `initial` is a defect but not a hard contradiction) and `RETRYABLE_NON_IDEMPOTENT_EFFECT` (a retryable error on a non-idempotent, effectful operation is a caller-visible hazard that the contract may still choose to accept).

### Portability determinism rule (narrowed)

The task book asks for "portable + determinism declarations that contradict the declared constraints". The implemented rule is deliberately narrower and mechanical: when `portability.level` is `portable` and `portability.deterministic` is `true`, an Effect with `kind` `clock` or `random` fails with `PORTABILITY_DETERMINISM_CONFLICT`, because such an effect makes byte-identical replay impossible by construction. Host-bound ports and free-form `constraints` strings are not heuristically judged; they remain review material for the architecture owner rather than machine vetoes.

### Generated type caveat

`CapabilityContract` and `ConformanceSuite` are generated from the schemas. The current generator projects `common.schema.json#/$defs/state` and `#/$defs/transition` as `never`, because they are reached through a resource-local `#/$defs/...` pointer. `src/schema-types.ts` therefore declares those two entities as read-only view interfaces mirroring the schema field by field, and derives every other alias from the generated types. The view types are output-only: every value reaching them has already passed Ajv validation. The generator and the generated files are untouched.
