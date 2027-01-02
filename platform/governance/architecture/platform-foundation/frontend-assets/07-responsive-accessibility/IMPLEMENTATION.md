# 代码现状与差异记录

> 目标与完成态归 [TARGET.md](TARGET.md)；契约入口归 [CONTRACTS.md](CONTRACTS.md)。本文件只记代码里现在真实是什么，不写计划。

## 断点与窄端现状

- 断点常量在 `platform/public/contracts/layout-tracks/src/index.ts`：`LAYOUT_BREAKPOINT_MIN_WIDTH`、`LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT`；轨道像素求解 `resolveLayoutTracks` / `resolveLayoutRegions` 同文件。
- 档位判定在 `platform/frontend/shells/implementations/partition/src/breakpoint.ts`：`minWidthAt` 取本档栅格轨道下限之和；`nextBreakpoint` 带迟滞，缩小立即降档。
- 参考视口在 `partition/src/geometry.ts` 取 `LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT[breakpoint]`；诊断页在 `partition/src/diagnosis.ts` 用同一视口算区矩形。
- 诊断组合面：`platform/tools/check-shell-assets.ts` 按 `layouts.length × 3` 统计；实测 29 档 × 3 端 = 87 组合。
- 窄端四条硬规矩写在 `platform/frontend/shells/implementations/partition/README.md`：触发器让位只在真有触发器时生效；手机端表格收成两列、页签保持横滚并加右缘渐隐；无主体段的横带首段吃余量、槽位可长到 `share` 上限，底栏整条占满、各项均分；按钮内 `<svg>` 走 `.kw-icon`。对应样式在 `partition/appearance/shell.css` 的 `data-kw-breakpoint='mobile'` 规则段。

## 无障碍现状

- 抽屉语义与焦点：`partition/src/bindings/drawer-a11y.ts` 写 `aria-expanded` / `aria-hidden`，关闭时挂 `inert`，焦点在抽屉内循环、关闭后归还触发器。
- 组件断言：dialog 测试断言 `role="dialog"`、`aria-modal="true"`、`aria-labelledby` 指向存在的标题与焦点归还；button 测试断言 `aria-disabled` 与图标 `.kw-icon` 规格；其余组件在各自 `tests/` 内有角色、状态断言。
- 减动效：`partition/appearance/shell.css` 的过渡包在 `@media (prefers-reduced-motion: no-preference)` 内；`motion-reduce` 是求值能力位之一。

## 当次改动产物（不进默认门禁）

- 视觉体检脚本与截图留在 worktree `.tmp/`（不提交）：逐元素越界 38 → 0、87 张截图、87 页断言、23 个带抽屉端组合交互、减动效核对。该数字来自当次 PR 自述，不是仓库常驻门禁；复跑方式以 `.tmp/` 内脚本为准。

## 已核对的缺口

- 组件自有媒体断点：`platform/frontend/components/dialog/appearance/look.css` 的 768px、`platform/frontend/components/cascade-dropdown/appearance/look.css` 的 720px，未消费断点词汇。
- 触控尺寸：`platform/frontend/components/table/appearance/look.css` 复选框 16px，低于外壳几何 `shell-touch-target`（32px）与组件 xs 控件下限（24px）。
- 平板收口不一致：region-2 的 tablet 覆盖里，ant-pro 收 64px、carbon-side 收 48px 图标轨；jira、mui-drawer、vs-code-explorer 保留 240px 文字侧栏。

## 差异记录

- 与任务前提核对：断点参考视口、四条规矩、87 组合、16px 复选框、768/720 自有断点、平板收口口径均与代码一致，未发现反向事实。
- 未覆盖项：低于各档 `minWidthAt` 的极窄视口兜底未在测试中验证；当前验收只按各档最小宽成立。
