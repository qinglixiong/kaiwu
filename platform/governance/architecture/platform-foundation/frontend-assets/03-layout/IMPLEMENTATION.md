# 代码现状与差异记录

> 本文件只记代码里现在真实是什么、在哪；目标归 [TARGET.md](TARGET.md)，契约面归 [CONTRACTS.md](CONTRACTS.md)。文档说法与代码不符时以代码为准，差异记在第二节。

## 一、现状定位

- 轨道模型：`platform/public/contracts/layout-tracks/src/index.ts`。五种轨道策略、宽档与断点枚举、断点下界（桌面 1120、平板 768）、参考视口（1440×900 / 1024×768 / 390×844）、轨道与区矩形求解；测试在 `platform/public/contracts/layout-tracks/tests/layout-tracks.test.ts`。
- 布局算法声明：`platform/frontend/shells/forms/` 下 29 份 `layouts/*.json`，schema `kaiwu.shell-layout/3`；每份含桌面 `grid` 与可选 `tablet / mobile` 覆盖、`containers`、`degraded`、`appearance`。
- 槽位求值唯一入口：`evaluateSlots`（`platform/frontend/shells/implementations/partition/src/evaluation.ts`），族内 `refineSharedBudgets` 做同段共享预算二次分配、`finalizeEvaluations` 收口空间证据强度；几何事实在 `platform/frontend/shells/implementations/partition/src/geometry.ts`，断点阶梯与迟滞在 `platform/frontend/shells/implementations/partition/src/breakpoint.ts`。
- 结果内联：栅格由 `geometry.ts` 的 `styleOf` 拼成 `grid-template-areas / columns / rows`；槽位份额写成 `--kw-pt-slot-width / height`（React / Vue 绑定），CSS 只当上限消费。
- 外观密度：算法 `appearance.density` → 装配 `appearanceDensity` → 根节点 `data-kw-density` → `platform/frontend/shells/implementations/partition/appearance/densities.css` 覆写松紧类令牌。区域密度：`regionDensityOf(width)` 由区分到的宽度派生，写 `data-kw-region-density`。
- 外壳几何令牌：`platform/frontend/tokens/cockpit-tokens/geometry/app-shell/contract.json` 为唯一真相源，由 `platform/tools/build-shell-tokens.ts` 生成 `appearance/shell-geometry.generated.css`，手改生成物无效。
- 组合诊断：`node platform/tools/check-shell-assets.ts`，29 档 × 3 端 = 87 组合逐档诊断；当前退出码 0，error / warn 为 0。

## 二、文档-代码差异（以代码为准）

- **shell-layout 未登记且缺测试**：包目录无 `tests/`，也不在[资产版本清单](../../../../standards/资产版本清单.json)登记行内；layer-map 标为 unregistered。
- **profile CSS 夹带结构**：`platform/frontend/shells/implementations/partition/appearance/profiles/` 各文件把抽屉宽（`.kw-pt-drawer` 的 `width`）、搜索框高（`.kw-pt-search` 的 `height`）、导航条目高度与间距写进 profile；结构应由几何与外壳几何令牌决定。
- **两个密度共写同一批令牌**：profile 与 density 都覆写 size / space 类语义令牌；manifest 装配顺序 profile 后写，在共有令牌上覆盖 density，组合结果依赖 CSS 顺序，无显式维度令牌分层。
- **schema 注释号滞后**：`shell-layout` 的 README 与 `src/index.ts` 顶部注释仍写 `kaiwu.shell-layout/2`，常量与 `contract.d.ts` 实际为 `/3`；以常量为准。
- **提示路径与代码不符**：密度档样式表不在 `cockpit-tokens/appearance/densities.css`；该文件不存在，实际是 `platform/frontend/shells/implementations/partition/appearance/densities.css`。
- **最小宽是派生值**：`minWidthAt` 由轨道在 `breakpoint.ts` 现算（固定列加 flex 下限加间距），布局 JSON 不存该字段。

## 三、没有把握的点

- 结构尺寸从 profile 移出后落哪一批几何令牌、是否需要新增 profile 无关的结构令牌角色，待 04 Theme & Token 层契约定稿。
- profile 与 density 的令牌分层（互不覆盖的维度令牌）尚未建立；当前组合结果依赖样式表顺序，长期口径待架构裁决。
