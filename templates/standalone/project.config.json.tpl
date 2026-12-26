{
  "schema": "kaiwu.product/2",
  "id": "{{projectId}}",
  "name": "{{title}}",
  "kind": "node-service",
  "maturity": "prototype",
  "role": "可由独立 checkout 安装、类型检查、构建、测试和启动的零第三方运行依赖 Node 服务（含浏览器前端）",
  "consumerSides": ["frontend", "backend"],
  "runtimeTargets": [
    { "runtime": "node", "version": ">=24.0.0", "entrypoint": "server.ts" },
    { "runtime": "browser", "version": ">=es2022", "entrypoint": "frontend/index.html" }
  ],
  "sourcePolicy": {
    "language": "typescript",
    "moduleSystem": "esm",
    "allowedNonTypeScript": []
  },
  "commands": {
    "typecheck": ["npm", "run", "typecheck"],
    "build": ["node", "build.ts"],
    "test": ["node", "--disable-warning=ExperimentalWarning", "--test", "tests/contract.test.ts"],
    "check": ["node", "check.ts"],
    "start": ["node", "server.ts"]
  },
  "contracts": [
    { "type": "json", "path": "contracts/constants.json", "version": "1.0.0", "consumers": ["frontend", "backend"] },
    { "type": "typescript", "path": "contracts/types.d.ts", "version": "1.0.0", "consumers": ["frontend", "backend"] }
  ],
  "capabilities": [
    {
      "id": "project-gate",
      "version": "{{projectGateVersion}}",
      "deliveryMode": "vendored-copy",
      "contractVersion": "{{projectGateVersion}}"
    }
  ],
  "paths": {
    "sourceRoots": ["frontend", "backend"],
    "tests": ["tests/contract.test.ts"],
    "generated": ["frontend/dist", "backend/dist"],
    "runtimeData": []
  },
  "modules": [
    {
      "id": "frontend",
      "responsibility": "浏览器端无头视图模型与页面渲染（不依赖 Node API）",
      "entrypoint": "frontend/app.ts",
      "publicExports": ["frontend/app.ts"]
    },
    {
      "id": "backend",
      "responsibility": "应用用例、HTTP 路由与协议映射",
      "entrypoint": "backend/http.ts",
      "publicExports": ["backend/http.ts"],
      "contracts": ["contracts/constants.json", "contracts/types.d.ts"]
    },
    {
      "id": "host",
      "responsibility": "Node HTTP 宿主与静态资源托管",
      "entrypoint": "server.ts",
      "dependsOn": ["backend"]
    }
  ],
  "environment": [
    { "name": "PORT", "type": "number", "required": false, "description": "HTTP 服务监听端口，缺省使用约定常量" },
    { "name": "HOST", "type": "string", "required": false, "description": "HTTP 服务监听地址，缺省 127.0.0.1" }
  ],
  "deploymentProfiles": [
    {
      "id": "local",
      "target": "local",
      "runtime": "node",
      "build": ["node", "build.ts"],
      "start": ["node", "server.ts"],
      "outputs": ["frontend/dist", "backend/dist"]
    }
  ],
  "aiInstructions": [
    { "path": "AGENTS.md", "purpose": "产品唯一 AI 入口：工程边界、命令与交付要求" }
  ],
  "projectContext": "project-context.json"
}