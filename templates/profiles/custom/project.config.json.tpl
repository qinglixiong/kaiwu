{
  "schema": "kaiwu.product/2",
  "id": "{{projectId}}",
  "name": "{{title}}",
  "kind": "custom",
  "maturity": "prototype",
  "role": "{{title}}：独立自包含产品骨架，零第三方运行依赖",
  "consumerSides": [
    "backend"
  ],
  "runtimeTargets": [
    {
      "runtime": "node",
      "version": ">=24.0.0",
      "entrypoint": "main.ts"
    }
  ],
  "sourcePolicy": {
    "language": "typescript",
    "moduleSystem": "esm",
    "allowedNonTypeScript": []
  },
  "commands": {
    "build": [
      "node",
      "build.ts"
    ],
    "test": [
      "node",
      "--disable-warning=ExperimentalWarning",
      "--test",
      "tests/smoke.test.ts"
    ],
    "check": [
      "node",
      "check.ts"
    ],
    "start": [
      "node",
      "main.ts"
    ]
  },
  "contracts": [],
  "capabilities": [
    {
      "id": "project-gate",
      "version": "{{projectGateVersion}}",
      "deliveryMode": "vendored-copy",
      "contractVersion": "{{projectGateVersion}}"
    }
  ],
  "paths": {
    "sourceRoots": [
      "src"
    ],
    "tests": [
      "tests/smoke.test.ts"
    ],
    "generated": [
      "dist"
    ],
    "runtimeData": []
  },
  "modules": [
    {
      "id": "app",
      "responsibility": "自定义项目入口与核心逻辑",
      "entrypoint": "main.ts",
      "publicExports": [
        "main.ts"
      ]
    }
  ],
  "environment": [],
  "deploymentProfiles": [],
  "aiInstructions": [
    {
      "path": "AGENTS.md",
      "purpose": "产品唯一 AI 入口：工程边界、命令与交付要求"
    }
  ],
  "projectContext": "project-context.json"
}
