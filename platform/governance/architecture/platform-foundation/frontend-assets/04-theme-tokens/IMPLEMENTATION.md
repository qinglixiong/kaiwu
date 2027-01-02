# 代码现状与差异记录

> 本文件只记代码里现在真实是什么、在哪；目标归 [TARGET.md](TARGET.md)，契约面归 [CONTRACTS.md](CONTRACTS.md)。文档说法与代码不符时以代码为准，差异记在第二节。

## 一、现状定位

- 令牌资产：`platform/frontend/tokens/cockpit-tokens/`。`appearance/tokens.css` 是三层主体，`base.css` 是重置与工具类，`texture.css` 是发丝边/阴影/玻璃质感层，`shell-geometry.generated.css` 是几何生成物；几何真源在 `geometry/app-shell/contract.json`。
- 主题资产：`platform/frontend/themes/` 下 `cockpit-theme`、`paper-theme`、`indigo-theme`，各带 `manifest.json`（`tokenOverrides` light/dark）与 `appearance/theme.css`；选择器为 `[data-theme='<id>']` 与 `[data-theme='<id>-dark']`。
- 机检入口：`npm run tokens:check` 反查生成物与几何契约一致；`platform/tools/tests/token-architecture.test.ts` 比对 manifest 覆写清单与 theme.css、校验装配顺序与几何生成；`platform/tools/tests/frontend-token-coverage.test.ts` 做令牌引用完整性；`cockpit-theme/tests/theme.test.ts` 守主题不碰几何、变量前缀与无自引用。
- 可切换集合枚举：`platform/app/showcase/model/projection.ts` 的 `loadThemes()` 遍历 `platform/frontend/themes/` 子目录，读 manifest 与 theme.css，从选择器正则解析明暗模式；预览客户端 `platform/app/clients/react/preview.ts` 的 `themeAttributeOf()` 按族与明暗派生 `data-theme`，默认族为 cockpit-theme。
- 暗色材质现状：`texture.css` 的 `:root` 定义亮色黑透明发丝边与亮部 elevation；暗色值挂在 `[data-theme='cockpit-dark']` 选择器块内。`paper-dark`、`indigo-dark` 不命中该块，继承亮色发丝边与亮部投影，暗色边框与阴影未独立适配。
- 正交现状：布局档 JSON 的 `appearance.profile`（7 档外观语汇）与 `appearance.density` 写在各 layout 档里；主题经 `html[data-theme]` 作用于整棵子树；仓库内不存在 Theme Matrix，任意皮肤 × profile × 密度组合都能渲染，对比度与材质冲突无校验。
- 登记状态：[资产版本清单](../../../../standards/资产版本清单.json) 内仅有 `cockpit-tokens`、`cockpit-theme`，均为 in-progress；`indigo-theme`、`paper-theme` 无登记行。

## 二、文档-代码差异（以代码为准）

- 既有口径称 indigo / paper「无 manifest / version」：代码里两者有 `manifest.json` 且内含 `version` 字段；实际缺少的是登记表行、`contract.d.ts`、`src/index.ts`、`tests/`、`version.json` 与 `.capability.json`。
- 审计记录称 `platform/public/contracts/` 有 19 个契约包；代码事实为 17 个包，其中没有 theme 包。
- cockpit 暗色块有少量变量（字体族、阴影档、弹出面等）在亮色块中定义，暗色侧由令牌层 `texture.css` 的 cockpit-dark 块补齐；补齐来源与清单尚未登记进契约面。

## 三、没有把握的点

- 产品宿主端（非 showcase / preview 客户端）如何下发 `data-theme` 与明暗，本仓未端到端追踪。
- paper / indigo 是否应复制 cockpit 的 `contract.d.ts` + `src/index.ts` 模式，仓库尚未规定。
- 三套主题 CSS 是否都被产品构建产物实际收录，目录扫描只覆盖 showcase 投影侧，未核到构建打包链路。
