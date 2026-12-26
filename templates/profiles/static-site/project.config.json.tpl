{
  "schema": "kaiwu.product/2",
  "id": "{{projectId}}",
  "name": "{{title}}",
  "kind": "static-site",
  "maturity": "prototype",
  "role": "{{title}}：独立自包含产品骨架，零第三方运行依赖",
  "consumerSides": [
    "frontend"
  ],
  "runtimeTargets": [
    {
      "runtime": "static",
      "version": ">=1",
      "entrypoint": "src/index.html"
    },
    {
      "runtime": "browser",
      "version": ">=es2022",
      "entrypoint": "src/index.html"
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
      "tests/site.test.ts"
    ],
    "check": [
      "node",
      "check.ts"
    ],
    "start": [
      "node",
      "serve.ts"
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
      "tests/site.test.ts"
    ],
    "generated": [
      "dist"
    ],
    "runtimeData": []
  },
  "modules": [
    {
      "id": "site",
      "responsibility": "静态页面与渐进增强脚本",
      "entrypoint": "src/main.ts",
      "publicExports": [
        "src/main.ts"
      ]
    }
  ],
  "environment": [
    {
      "name": "PORT",
      "type": "number",
      "required": false,
      "description": "本地静态预览端口"
    }
  ],
  "deploymentProfiles": [
    {
      "id": "static",
      "target": "static",
      "runtime": "static",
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
