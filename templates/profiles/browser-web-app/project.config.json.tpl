{
  "schema": "kaiwu.product/2",
  "id": "{{projectId}}",
  "name": "{{title}}",
  "kind": "browser-web-app",
  "maturity": "prototype",
  "role": "{{title}}：独立自包含产品骨架，零第三方运行依赖",
  "consumerSides": [
    "frontend"
  ],
  "runtimeTargets": [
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
      "tests/app.test.ts"
    ],
    "generated": [
      "dist"
    ],
    "runtimeData": []
  },
  "modules": [
    {
      "id": "model",
      "responsibility": "与 DOM 无关的视图状态与业务规则",
      "entrypoint": "src/model.ts",
      "publicExports": [
        "src/model.ts"
      ]
    },
    {
      "id": "ui",
      "responsibility": "浏览器页面渲染与事件绑定",
      "entrypoint": "src/app.ts",
      "dependsOn": [
        "model"
      ]
    }
  ],
  "environment": [
    {
      "name": "PORT",
      "type": "number",
      "required": false,
      "description": "本地预览端口"
    }
  ],
  "deploymentProfiles": [
    {
      "id": "browser",
      "target": "static",
      "runtime": "browser",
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
