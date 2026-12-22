# software-catalog 生成器

把平台软件目录正本 `governance/J02_docs/software-catalog/catalog.json`（schema `software-catalog/2`）投影成给人看的文档与给机器读的门牌：

- `governance/J02_docs/software-catalog/目录.md`：系统总表（含版本、`#platform/<system>` 门面列）、版本与生命周期口径、层级图、83 层归位全表；
- `governance/J02_docs/software-catalog/entries/<system>.md`：每个 System 一页（版本、消费类型、兼容策略、适用/不适用场景、示例、支持渠道、发布记录、门面命名空间、契约、依赖、归位层、验收信号）；
- `platform/<system>/README.md`：系统门牌（版本、适用场景、示例、支持渠道与按是否开门面分流的用法）；
- `platform/<system>/catalog-info.yaml`：Backstage 实体格式，增补 version / consumption / compatibility / support / whenToUse / whenNotToUse / examples / releases。

用法：

```
node platform/delivery/I01_build/generators/software-catalog/build.mjs           # 重建
node platform/delivery/I01_build/generators/software-catalog/build.mjs --check   # 只比对，不一致退出 1
```

生成物由 `build-all.mjs` 统一编排，是投影、不手改；要改内容改 `catalog.json`，再跑生成器与门禁 `检查软件目录.mjs`。系统门面命名空间由 `platform/<system>/index.mjs` 的 `export * as <ns> from './<layerDir>/...'` 自动解析，门面策略见 ADR-0048 与门禁 `检查软件目录.mjs`。
