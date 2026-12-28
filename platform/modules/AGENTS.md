# Kaiwu modules — 业务模块规则

> 本目录规则正文在 [`platform/app/AGENTS.md`](../app/AGENTS.md)（应用骨架与业务模块共用一套约束）；先读[根 AGENTS.md](../../AGENTS.md) 与[平台指引](../AGENTS.md)。

模块只通过 `platform/app/types.ts` 的模块契约挂载，不互相 import，不渲染全局 Shell，不复制主题 token。
