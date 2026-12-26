{
  "schema": "kaiwu.product/2",
  "id": "{{projectId}}",
  "name": "{{title}}",
  "kind": "cloudflare-worker",
  "maturity": "prototype",
  "role": "{{title}}：独立自包含产品骨架，零第三方运行依赖",
  "consumerSides": [
    "backend"
  ],
  "runtimeTargets": [
    {
      "runtime": "cloudflare-workers",
      "version": ">=2024-01-01",
      "entrypoint": "src/worker.ts"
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
      "tests/worker.test.ts"
    ],
    "check": [
      "node",
      "check.ts"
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
      "tests/worker.test.ts"
    ],
    "generated": [
      "dist"
    ],
    "runtimeData": []
  },
  "modules": [
    {
      "id": "worker",
      "responsibility": "边缘请求处理与响应生成",
      "entrypoint": "src/worker.ts",
      "publicExports": [
        "src/worker.ts"
      ]
    }
  ],
  "environment": [],
  "deploymentProfiles": [
    {
      "id": "cloudflare",
      "target": "cloudflare-workers",
      "runtime": "cloudflare-workers",
      "build": [
        "node",
        "build.ts"
      ],
      "outputs": [
        "dist"
      ]
    }
  ],
  "aiInstructions": [
    {
      "path": "AGENTS.md",
      "purpose": "产品唯一 AI 入口：工程边界、命令与交付要求"
    }
  ],
  "projectContext": "project-context.json"
}
