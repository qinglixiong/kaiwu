# 资产与层归属（ASSET-REGISTRY）

> 状态：本文件是 [`layer-map.json`](layer-map.json) 与[资产版本清单](../../../standards/资产版本清单.json) 的人工投影，只回答「哪个资产归哪层、登记了没有」。版本、日期、成熟度一律不抄，看登记表；层状态由 `check:docs` 现算。

| 层 | 归属资产（登记表内） | 文档已引用但未登记 | 按机制承载（无自有资产） |
|---|---|---|---|
| 01 Slot & Capability | `shell-slots` | `capability-contract` | — |
| 02 Shell | `partition`（现役）、`console` / `topnav`（旧形态保留位） | `shell-layout` | — |
| 03 Layout | `layout-tracks` | `shell-layout` | 几何求值在 `partition/src/evaluation.ts` |
| 04 Theme & Token | `cockpit-tokens`、`cockpit-theme` | `indigo-theme`、`paper-theme` | theme 契约待建 |
| 05 Component | `button`、`cascade-dropdown`、`cascade-nav`、`checkbox`、`dialog`、`input`、`select`、`switch`、`table`、`tabs`、`toast`、`base-primitives` | — | — |
| 06 Interaction & Behavior | 无 | — | `partition`、`view-runtime`、`view-bindings` |
| 07 Responsive & Accessibility | 无 | — | `partition`、`layout-tracks`、`base-primitives` |

## 使用规则

- 新增或退役资产：改 [`layer-map.json`](layer-map.json) 与登记表，本表跟着改一行；三处不一致以登记表为准并当批修齐。
- 「文档已引用但未登记」这几行是缺口，不是许可：登记前不许在文档里当成已可用资产写。
- 06/07 没有自有资产是设计事实，不是遗漏；它们的状态按承载资产派生。
