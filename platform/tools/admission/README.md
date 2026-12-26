# Legacy admission v1

此目录仅保留旧版平台准入实现，用于历史审计和受控回滚。

- 固定目录结构、目录深度、文件数量和源码行数规则已按 ADR-0075 退役。
- 不得将此实现用于新项目、模板、生成器或独立产品 CI。
- 现行产品准入：\`platform/public/test-suites/project-gate\`（\`kaiwu.product/2\`）。
- 现行平台能力包准入：\`platform/tools/check-capabilities.ts\`。
- 资产复制与版本清单不再依赖本目录的旧产品准入定义。

保留旧源代码不代表它仍是活动质量门。