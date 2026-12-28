{
  "schema": "kaiwu.project-context/1",
  "projectId": "{{projectId}}",
  "updatedAt": "2026-01-01T00:00:00.000Z",
  "intent": "{{title}}：从可运行的最小独立产品开始演进，具体业务目标待与用户确认。",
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
      "statement": "默认采用该 profile 的最小 TypeScript + ESM 骨架，零第三方运行依赖；具体框架与数据方案待需求明确后再选型。",
      "status": "open"
    },
    {
      "id": "task-first-slice",
      "kind": "task",
      "statement": "在生成骨架内实现首个可独立运行、可测试、可通过项目门禁的真实功能切片。",
      "status": "open"
    }
  ],
  "acceptance": [
    {
      "id": "acc-standalone-commands",
      "statement": "生成骨架的首次接入验收：在干净 checkout 中 npm run build、npm test、npm run check 通过（一次性脚手架可用性基线，不作为每次交付的强制检查）。",
      "status": "pending"
    }
  ],
  "evidence": [
    {
      "kind": "test",
      "summary": "生成模板后尚未运行产品测试。",
      "result": "not-run"
    }
  ]
}
