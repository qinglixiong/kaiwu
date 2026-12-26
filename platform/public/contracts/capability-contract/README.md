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
