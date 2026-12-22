# software-catalog 生成器

把平台软件目录正本 `J_governance/J02_docs/software-catalog/catalog.json` 投影成两份给人看的文档：

- `J_governance/J02_docs/software-catalog/目录.md`：系统总表、层级图、83 层归位全表；
- `J_governance/J02_docs/software-catalog/entries/<system>.md`：每个 System 一页（身份、契约、依赖、归位层、验收信号）。

用法：

```
node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs           # 重建
node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs --check   # 只比对，不一致退出 1
```

生成物由 `build-all.mjs` 统一编排，是投影、不手改；要改内容改 `catalog.json`，再跑生成器与门禁 `检查软件目录.mjs`。
