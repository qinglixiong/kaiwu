# Shared Public Contracts

This directory owns cross-system structural contracts that have no single domain-system owner.

- `diagnostic.schema.json`: the common machine-readable Diagnostic shape used by Result-returning APIs.
- `source-reference.schema.json`: the common immutable pointer to an owner-managed fact, including revision/digest and observation time.

These schemas do not own domain records. A consumer may reference them but must not fork their field definitions. JSON Schema Draft 2020-12 is normative; TypeScript types are generated from the schemas.
