# 前端资产层（frontend-assets）

> 状态：in-progress · 七层按依赖排序。本文件只导航与状态，层内事实在层目录六个文件里；层状态由 [`layer-map.json`](layer-map.json) + 登记表 `maturity` 现算（规则见 [QUALITY-STANDARDS](QUALITY-STANDARDS.md)），人写的状态改了不算。

## 七层

| 层 | 一句话目标 | 归属目录 | owner 契约 | 状态 |
|---|---|---|---|---|
| [01 Slot & Capability](01-slot-capability/README.md) | 产品只声明能力与承载需求，平台决定放哪；16 槽全局唯一，外壳与产品都不得自造槽位 | `public/contracts/shell-slots`、`public/contracts/capability-contract` | `shell-slots`（未登记：capability-contract） | in-progress |
| [02 Shell](02-shell/README.md) | 同一产品换外壳，页面/路由/数据/权限不变，只换组织方式 | `frontend/shells/forms/region-*`、`frontend/shells/implementations/partition` | `shell-layout`（未登记） | in-progress |
| [03 Layout](03-layout/README.md) | 同一外壳在不同视口与密度下，几何由求值器一次算出、DOM 接结果、CSS 不再算第二套 | `public/contracts/layout-tracks`、`partition/src/evaluation.ts` | `layout-tracks` | in-progress |
| [04 Theme & Token](04-theme-tokens/README.md) | 任意主题 × 任意外壳 × 明暗两态都成立，视觉全走令牌、结构不由主题决定 | `frontend/tokens/*`、`frontend/themes/*` | cockpit-tokens（theme 契约待建） | in-progress |
| [05 Component](05-components/README.md) | 任意组件在外壳 × 主题 × 密度 × 断点四维下契约一致 | `frontend/components`（11 个包）、`frontend/primitives` | 各包 `contract.d.ts` | in-progress |
| [06 Interaction & Behavior](06-interaction/README.md) | 交互与状态行为跨外壳一致，键盘/焦点/浮层/持久化只走一套机制 | 横切机制（`partition/bindings/*`、`partition` 的 `shell.css`、`app/clients`） | 无独立资产；见层 CONTRACTS | in-progress |
| [07 Responsive & Accessibility](07-responsive-accessibility/README.md) | 三端断点与无障碍基线全线成立，窄端不是事后补丁 | 横切机制（`LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT`、mobile-carrying、各包 `tests/`） | 无独立资产；见层 CONTRACTS | in-progress |

01–05 是有目录与登记行的真资产层；06–07 是横切机制，没有独立资产树，文档只写「谁负责、契约在哪、验收怎么判」。

## 其余入口

- 资产与层的唯一映射：[`layer-map.json`](layer-map.json)；登记行与版本：[资产版本清单](../../../standards/资产版本清单.json)。
- 层归属的投影表：[ASSET-REGISTRY.md](ASSET-REGISTRY.md)；施工依赖与并行划分：[ROADMAP.md](ROADMAP.md)；防腐规则：[QUALITY-STANDARDS.md](QUALITY-STANDARDS.md)。
- 前端目录的增量规则仍归 [`platform/frontend/AGENTS.md`](../../../../frontend/AGENTS.md)，本树不复制。
