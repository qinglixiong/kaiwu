# 构建与发布（build-release）

导航：[平台基础建设域总索引](../README.md)。

本轮只建 README：职责与依赖，未展开设计与验收。

## 职责

提供构建预设、契约类型生成与发布版本清单聚合；版本事实不进散文，唯一来源见资产登记表。

## 位置与现状

- 构建预设：[`platform/public/build-presets`](../../../../public/build-presets)，现役 `esbuild`、`ts-node`。
- 契约类型生成：[`generate-contract-types.ts`](../../../../tools/generate-contract-types.ts)，以 JSON Schema 为唯一手写结构源，投影运行时字面量与编译期类型。
- 发布清单：[`release-manifest.ts`](../../../../tools/release-manifest.ts) 把资产版本、Profile 版本与模板摘要聚合到平台版本；平台版本只聚合摘要，不覆盖资产版本。
- 版本策略唯一 owner：[发布与版本策略.md](../../../standards/发布与版本策略.md)。

## 依赖

- 各能力包 `manifest.json` / `version.json` 与 [资产版本清单.json](../../../standards/资产版本清单.json)；需要写版本时只链接登记表，不写版本字面量。
- 工程工具入口见 [`platform/tools/README.md`](../../../../tools/README.md)。

## 不做什么

- 不在 md 散文里维护版本号、日期或成熟度。
- 不替能力资产决定升级节奏；模板升级不自动改写已生成产品。
