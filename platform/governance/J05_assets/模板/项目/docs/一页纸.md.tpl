# {{projectTitle}} · 一页纸

> 第 1 轮立项产物；用法见 `platform/governance/J02_docs/活文档地图.md`。写短，只写拍板过的话。

## 是什么（一句话）

{{projectDescription}}

## 给谁用

- <主要使用者与使用场景>
- 接手本项目的开发与 AI 会话

## 范围（做什么）

- <本轮要交付的能力，一条一句>

## 非目标（明确不做）

- <容易被误以为要做、但本轮不做的事>

## 验收现象（能肉眼判断对错）

1. 打开 `/{{projectId}}/business/main/home`，看到「{{projectTitle}} · 首页」与示例条目数量 = 对。
2. 调用 `GET /api/{{projectId}}/items.list`，返回 `{ ok: true, data: { rows: [...] } }` = 对。

## 成功度量

- `projects/{{projectId}}/tests/{{projectId}}.test.mjs` 全绿；全量门禁 `node platform/quality/J06_scripts/脚本/检查全部.mjs` 通过。
