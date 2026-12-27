{
  "schema": "kaiwu.project/1",
  "projectId": "{{projectId}}",
  "name": "{{title}}",
  "kind": "service",
  "description": "可由独立 checkout 安装、类型检查、构建、测试和启动的零第三方运行依赖 Node 服务（含浏览器前端）",
  "modules": [
    {
      "moduleId": "frontend",
      "name": "Browser Frontend",
      "kind": "application",
      "responsibility": "浏览器端入口：渲染页面、调用后端 HTTP 契约，零第三方运行依赖。",
      "locationIds": [
        "loc-source-1",
        "loc-generated-1"
      ],
      "entrypoints": [
        "frontend/app.ts"
      ],
      "publicExports": [],
      "publicInterfaces": [
        {
          "kind": "project-contract",
          "id": "contracts-constants.json"
        },
        {
          "kind": "project-contract",
          "id": "contracts-types.d.ts"
        }
      ],
      "dependencies": [],
      "projectContractRefs": [
        "contracts-constants.json",
        "contracts-types.d.ts"
      ],
      "provides": [],
      "consumes": [],
      "targetRefIds": [
        "target-2"
      ],
      "tags": [
        "frontend",
        "browser"
      ]
    },
    {
      "moduleId": "backend",
      "name": "Node Backend",
      "kind": "service",
      "responsibility": "Node HTTP 服务：实现后端契约、提供静态资源与健康接口。",
      "locationIds": [
        "loc-source-2",
        "loc-generated-2"
      ],
      "entrypoints": [
        "backend/http.ts"
      ],
      "publicExports": [],
      "publicInterfaces": [
        {
          "kind": "project-contract",
          "id": "contracts-constants.json"
        },
        {
          "kind": "project-contract",
          "id": "contracts-types.d.ts"
        }
      ],
      "dependencies": [],
      "projectContractRefs": [
        "contracts-constants.json",
        "contracts-types.d.ts"
      ],
      "provides": [],
      "consumes": [],
      "targetRefIds": [
        "target-1"
      ],
      "tags": [
        "backend",
        "node"
      ]
    }
  ],
  "packages": [],
  "locations": [
    {
      "locationId": "loc-source-1",
      "kind": "source",
      "path": "frontend",
      "required": true,
      "include": [
        "**/*.ts",
        "**/*.html",
        "**/*.css"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-source-2",
      "kind": "source",
      "path": "backend",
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
      "path": "tests/contract.test.ts",
      "required": true,
      "include": [
        "**/*.ts"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-generated-1",
      "kind": "generated",
      "path": "frontend/dist",
      "required": false,
      "include": [
        "**/*"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-generated-2",
      "kind": "generated",
      "path": "backend/dist",
      "required": false,
      "include": [
        "**/*"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-contract-1",
      "kind": "contract",
      "path": "contracts/constants.json",
      "required": true,
      "include": [
        "**/*"
      ],
      "exclude": []
    },
    {
      "locationId": "loc-contract-2",
      "kind": "contract",
      "path": "contracts/types.d.ts",
      "required": true,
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
          "loc-source-2"
        ],
        "extensions": [
          ".ts",
          ".html"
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
  "projectContracts": [
    {
      "id": "contracts-constants.json",
      "type": "json",
      "locationId": "loc-contract-1",
      "version": "1.0.0",
      "owner": "kaiwu-template",
      "consumers": [
        "frontend",
        "backend"
      ]
    },
    {
      "id": "contracts-types.d.ts",
      "type": "typescript",
      "locationId": "loc-contract-2",
      "version": "1.0.0",
      "owner": "kaiwu-template",
      "consumers": [
        "frontend",
        "backend"
      ]
    }
  ],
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
      "deliveryKind": "vendored-source",
      "provenanceRef": "prov-project-gate"
    },
    {
      "assetId": "ai-dev-control-plane",
      "assetVersion": "{{aiDevControlPlaneVersion}}",
      "deliveryKind": "vendored-source",
      "provenanceRef": "prov-ai-dev-control-plane"
    }
  ],
  "commands": [
    {
      "commandId": "cmd-typecheck",
      "purpose": "typecheck",
      "runnerRef": {
        "runnerId": "node",
        "runnerVersion": "24.0.0"
      },
      "argv": [
        "npm",
        "run",
        "typecheck"
      ],
      "environmentRefs": [],
      "required": false
    },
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
        "tests/contract.test.ts"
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
      "description": "HTTP 服务监听端口，缺省使用约定常量"
    },
    {
      "name": "HOST",
      "valueType": "string",
      "required": false,
      "scope": "runtime",
      "description": "HTTP 服务监听地址，缺省 127.0.0.1"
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
      "role": "可由独立 checkout 安装、类型检查、构建、测试和启动的零第三方运行依赖 Node 服务（含浏览器前端）",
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
            "frontend/dist",
            "backend/dist"
          ]
        }
      ]
    }
  }
}
