{
  "openapi": "3.1.0",
  "info": {
    "title": "{{projectTitleJson}}接口契约",
    "version": "1.0.0",
    "description": "开物活文档契约：paths 的键是宿主动作地址；每个操作写 x-kaiwu-action（对应 server.mjs 的 actions 键）与 x-kaiwu-require（与代码 require 一致）。改契约先于改代码。"
  },
  "paths": {
    "/api/{{projectId}}/items.list": {
      "get": {
        "x-kaiwu-action": "items.list",
        "x-kaiwu-require": ["view", "business"],
        "summary": "示例条目列表",
        "responses": {
          "200": { "description": "{ ok: true, data: { rows: Item[] } }" },
          "403": { "description": "{ ok: false, error: { code: 'FORBIDDEN', message: '…' } }" }
        }
      }
    }
  },
  "components": {
    "schemas": {
      "Item": {
        "type": "object",
        "required": ["id", "name"],
        "properties": {
          "id": { "type": "string", "description": "条目唯一标识" },
          "name": { "type": "string", "description": "条目名称" }
        }
      }
    }
  }
}
