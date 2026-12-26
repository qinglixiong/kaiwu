{
  "schema": "kaiwu.product/2",
  "id": "{{projectId}}",
  "name": "{{title}}",
  "kind": "full-stack-web-app",
  "maturity": "prototype",
  "role": "{{title}}：独立自包含产品骨架，零第三方运行依赖",
  "consumerSides": [
    "frontend",
    "backend"
  ],
  "runtimeTargets": [
    {
      "runtime": "node",
      "version": ">=24.0.0",
      "entrypoint": "server.ts"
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
      "tests/app.test.ts"
    ],
    "check": [
      "node",
      "check.ts"
    ],
    "start": [
      "node",
      "server.ts"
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
      "tests/app.test.ts"
    ],
    "generated": [
      "dist"
    ],
    "runtimeData": []
  },
  "modules": [
    {
      "id": "shared",
      "responsibility": "前后端共享的纯业务规则",
      "entrypoint": "src/shared.ts",
      "publicExports": [
        "src/shared.ts"
      ]
    },
    {
      "id": "client",
      "responsibility": "浏览器交互与页面渲染",
      "entrypoint": "src/app.ts",
      "dependsOn": [
        "shared"
      ]
    },
    {
      "id": "server",
      "responsibility": "HTTP 宿主与 API 路由",
      "entrypoint": "server.ts",
      "dependsOn": [
        "shared"
      ]
    }
  ],
  "environment": [
    {
      "name": "PORT",
      "type": "number",
      "required": false,
      "description": "HTTP 服务端口"
    }
  ],
  "deploymentProfiles": [
    {
      "id": "local",
      "target": "local",
      "runtime": "node",
      "build": [
        "node",
        "build.ts"
      ],
      "start": [
        "node",
        "server.ts"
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
