{
  "schema": "kaiwu.project/1",
  "projectId": "{{projectId}}",
  "name": "{{title}}",
  "kind": "application",
  "description": "{{title}}：独立产品骨架，组件与令牌以平台依赖形式消费，构建产物零运行依赖",
  "modules": [],
  "packages": [],
  "locations": [
    {
      "locationId": "loc-scripts-1",
      "kind": "source",
      "path": "scripts",
      "required": true,
      "include": [
        "**/*.ts"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-source-1",
      "kind": "source",
      "path": "src",
      "required": true,
      "include": [
        "**/*.ts",
        "**/*.html",
        "**/*.css"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-test-1",
      "kind": "test",
      "path": "tests/app.test.ts",
      "required": true,
      "include": [
        "**/*.ts"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-generated-1",
      "kind": "generated",
      "path": "dist",
      "required": false,
      "include": [
        "**/*"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-instructions",
      "kind": "instruction",
      "path": "AGENTS.md",
      "required": true,
      "include": [
        "**/*.md"
      ],
      "exclude": []
    }
  ],
  "sourcePolicy": {
    "languages": [
      {
        "languageRefId": "lang-ts",
        "language": "TypeScript",
        "moduleSystem": "ESM",
        "locationIds": [
          "loc-source-1",
          "loc-scripts-1"
        ],
        "extensions": [
          ".ts",
          ".html",
          ".css"
        ]
      }
    ]
  },
  "profileRefs": [
    {
      "refId": "prof-default",
      "profileId": "default",
      "profileVersion": "1.0.0",
      "scope": {
        "kind": "project"
      }
    }
  ],
  "targetRefs": [
    {
      "refId": "target-1",
      "profileRefId": "prof-default",
      "targetId": "node",
      "targetVersion": "24.0.0",
      "scope": {
        "kind": "project"
      }
    },
    {
      "refId": "target-2",
      "profileRefId": "prof-default",
      "targetId": "browser",
      "targetVersion": "1.0.0",
      "scope": {
        "kind": "project"
      }
    }
  ],
  "projectContracts": [],
  "capabilityRefs": [
    {
      "refId": "ref-project-gate",
      "capabilityId": "project-gate",
      "contractVersion": "{{projectGateVersion}}",
      "role": "consumes"
    },
    {
      "refId": "ref-ai-dev-control-plane",
      "capabilityId": "ai-dev-control-plane",
      "contractVersion": "{{aiDevControlPlaneVersion}}",
      "role": "consumes"
    }
  ],
  "assetRefs": [
    {
      "assetId": "project-gate",
      "assetVersion": "{{projectGateVersion}}",
      "deliveryKind": "package",
      "provenanceRef": "prov-project-gate"
    },
    {
      "assetId": "ai-dev-control-plane",
      "assetVersion": "{{aiDevControlPlaneVersion}}",
      "deliveryKind": "package",
      "provenanceRef": "prov-ai-dev-control-plane"
    },
    {
      "assetId": "view-runtime",
      "assetVersion": "0.1.0",
      "deliveryKind": "package",
      "provenanceRef": "prov-view-runtime"
    },
    {
      "assetId": "button",
      "assetVersion": "0.5.0",
      "deliveryKind": "package",
      "provenanceRef": "prov-button"
    },
    {
      "assetId": "dialog",
      "assetVersion": "0.5.0",
      "deliveryKind": "package",
      "provenanceRef": "prov-dialog"
    },
    {
      "assetId": "cockpit-tokens",
      "assetVersion": "0.3.1",
      "deliveryKind": "package",
      "provenanceRef": "prov-cockpit-tokens"
    }
  ],
  "commands": [
    {
      "commandId": "cmd-build",
      "purpose": "build",
      "runnerRef": {
        "runnerId": "node",
        "runnerVersion": "24.0.0"
      },
      "argv": [
        "node",
        "build.ts"
      ],
      "environmentRefs": [],
      "required": true
    },
    {
      "commandId": "cmd-test",
      "purpose": "test",
      "runnerRef": {
        "runnerId": "node",
        "runnerVersion": "24.0.0"
      },
      "argv": [
        "node",
        "--disable-warning=ExperimentalWarning",
        "--test",
        "tests/app.test.ts"
      ],
      "environmentRefs": [],
      "required": true
    },
    {
      "commandId": "cmd-check",
      "purpose": "check",
      "runnerRef": {
        "runnerId": "node",
        "runnerVersion": "24.0.0"
      },
      "argv": [
        "node",
        "check.ts"
      ],
      "environmentRefs": [],
      "required": true
    },
    {
      "commandId": "cmd-start",
      "purpose": "start",
      "runnerRef": {
        "runnerId": "node",
        "runnerVersion": "24.0.0"
      },
      "argv": [
        "node",
        "server.ts"
      ],
      "environmentRefs": [],
      "required": false
    }
  ],
  "environment": [
    {
      "name": "PORT",
      "valueType": "number",
      "required": false,
      "scope": "runtime",
      "description": "HTTP 服务端口"
    }
  ],
  "instructionRefs": [
    {
      "instructionId": "agents",
      "locationId": "loc-instructions",
      "scope": "project",
      "priority": 0
    }
  ],
  "metadata": {
    "kaiwu.product": {
      "maturity": "prototype",
      "role": "{{title}}：独立产品骨架，组件与令牌以平台依赖形式消费，构建产物零运行依赖",
      "consumerSides": [
        "frontend",
        "backend"
      ],
      "projectContext": "project-context.json",
      "deploymentProfiles": [
        {
          "id": "local",
          "target": "node",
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
      ]
    }
  }
}
