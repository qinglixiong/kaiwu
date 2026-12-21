# live-docs 生成器（活文档·参考型投影）

- 作用：把各业务项目 `docs/contracts/*.openapi.json` 接口契约投影为项目内两份参考型活文档：`docs/generated/接口参考.md`、`docs/generated/数据字典.md`。
- 唯一源：契约文件（contract-first）；生成物头部带生成器标记，禁止手改。
- 用法：`node build.mjs` 重建；`node build.mjs --check` 只比对（过期即退出 1）。
- 守门：`J_governance/J03_rules/门禁/检查活文档.mjs`（同时校验契约动作与 `server.mjs` 动作、权限一致）。
- 口径：`J_governance/J02_docs/活文档地图.md`（业务项目行）、`J_governance/J02_docs/adr/ADR-0042-活文档机制与生成门禁.md`。
- 测试：`tests/live-docs.test.mjs`。