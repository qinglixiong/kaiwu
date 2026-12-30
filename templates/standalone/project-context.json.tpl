{
  "schema": "kaiwu.project-context/1",
  "projectId": "{{projectId}}",
  "updatedAt": "{{createdAt}}",
  "intent": "{{title}}",
  "entries": [
    {
      "id": "unknown-business-goal",
      "kind": "unknown",
      "statement": "目标用户、核心业务目标与首期验收口径尚未由用户确认。",
      "status": "open"
    },
    {
      "id": "suggestion-default-stack",
      "kind": "ai-suggestion",
      "statement": "默认采用 TypeScript + ESM、零第三方运行依赖与 Node 原生类型剥离构建。",
      "status": "open"
    },
    {
      "id": "task-first-slice",
      "kind": "task",
      "statement": "实现首个可独立运行、可测试、可通过项目门禁的垂直功能切片。",
      "status": "open"
    }
  ],
  "acceptance": [
    {
      "id": "acc-runs",
      "statement": "产品能从干净 checkout 独立启动，首页与健康接口可访问，构建、测试与项目门禁全部通过。",
      "status": "pending"
    }
  ],
  "evidence": []
}
