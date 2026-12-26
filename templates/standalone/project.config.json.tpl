{
  "schema": "kaiwu.product/2",
  "id": "{{id}}",
  "name": "{{title}}",
  "kind": "node-service",
  "runtimeTargets": [
    {
      "runtime": "node",
      "version": ">=26",
      "entrypoint": "server.ts"
    }
  ],
  "sourcePolicy": {
    "language": "typescript",
    "moduleSystem": "esm",
    "allowedNonTypeScript": []
  },
  "commands": {
    "typecheck": ["npm", "run", "typecheck"],
    "build": ["npm", "run", "build"],
    "test": ["npm", "test"],
    "check": ["npm", "run", "check"],
    "start": ["npm", "start"]
  },
  "contracts": [
    {
      "type": "typescript",
      "path": "contracts/types.d.ts",
      "version": "1.0.0",
      "consumers": ["frontend", "backend"]
    }
  ],
  "capabilities": [
    {
      "id": "project-gate",
      "version": "0.2.0",
      "deliveryMode": "vendored-copy",
      "contractVersion": "0.2.0"
    }
  ],
  "maturity": "prototype",
  "role": "Node ESM 独立产品起始模板"
}
