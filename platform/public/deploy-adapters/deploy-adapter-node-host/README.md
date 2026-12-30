# node-host 部署适配器（保留位）

一个适配器只回答「怎么把产物落到某类宿主」：`plan` 是纯函数（只读声明、不碰宿主），`executeStep` 才碰宿主。

- 已装：`../deploy-adapter-cloudflare`（Cloudflare Pages + Workers）
- 本目录：自托管 node 进程的位置已留。`adapter.json`、`host-capability.json` 与 `contract.d.ts` 已按契约定死并通过校验；`plan` / `planCleanup` / `executeStep` / `cliMain` 签名齐备但未实现，被调用即抛错，不静默降级。
- plan 的 schema 是 `kaiwu.node-host-adapter-plan/1`，与 cloudflare 的命名空间分开，互不混用。
- 资产可整体删除（`removable: true`），删除后平台桶零引用。
