{
  "schema": "kaiwu.product/1",
  "id": "{{id}}",
  "name": "{{title}}",
  "kind": "node-service",
  "runtime": {
    "target": "node",
    "module": "esm",
    "minimumVersion": "26"
  },
  "source": {
    "language": "typescript",
    "typecheck": "npm run typecheck"
  },
  "contracts": {
    "directory": "contracts"
  },
  "capabilities": [],
  "deploymentProfiles": []
}
