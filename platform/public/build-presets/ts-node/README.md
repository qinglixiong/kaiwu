# ts-node

> public build-preset · Node-specific TypeScript source transpiler, not a product runtime.

This capability uses Node `module.stripTypeScriptTypes` to transform TypeScript source to JavaScript/MJS and rewrite relative `.ts` import specifiers. The package currently declares Node `>=24`; new Node-based Kaiwu tools use the scoped Node 26 baseline from ADR-0072. This is a build-tool requirement, not a universal production runtime.

It performs transpilation only. It does **not** perform static TypeScript type checking; consumers must run a real `tsc --noEmit` or equivalent typecheck separately. Workers/browser targets require their own compatible build adapter.

Public contract: `contract.d.ts`, `manifest.json`, `version.json`, and tests. Internal implementation is `src/*.ts`; consumers must not import private files. API: `compileSources(sources, options)` and `rewriteSpecifiers(code, baseDir)`.

The source is TypeScript. Any first-party MJS tests are migration input under ADR-0073; do not add new MJS tests. The package is copied explicitly, has no platform runtime registration, and can be removed by deleting its product-local `assets/<cap>/` directory and references. Upgrade by reviewing a diff; never overwrite local modifications silently.

Historical origin: `examples/migrated-storefront/build.mjs` (provenance only, not a runtime dependency).
