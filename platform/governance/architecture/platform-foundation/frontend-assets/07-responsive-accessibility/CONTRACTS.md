# 契约入口与缺口

> 代码现状定位归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；结构边界归 [ARCHITECTURE.md](ARCHITECTURE.md)。

## owner 契约入口

| 主题 | 入口 | 关键字段 / 函数 | 消费方 |
|---|---|---|---|
| 断点词汇与轨道求解 | [`platform/public/contracts/layout-tracks/`](../../../../../public/contracts/layout-tracks/) | `LAYOUT_BREAKPOINTS`、`LAYOUT_BREAKPOINT_MIN_WIDTH`、`LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT`、`minTracksSize`、`resolveLayoutRegions` | partition 求值、诊断、截图基准 |
| 档位判定与迟滞 | [`platform/frontend/shells/implementations/partition/src/breakpoint.ts`](../../../../../frontend/shells/implementations/partition/src/breakpoint.ts) | `minWidthAt`、`resolveBreakpointForWidth`、`nextBreakpoint`、`breakpointResolverFor` | 外壳求值、客户端断点解析 |
| 承载位与抽屉盒 | `shell-slots` 契约 | `SHELL_SURFACES`、`SHELL_DRAWER_BOX` | 手机档承载评估、抽屉样式 |
| 窄端结构样式 | partition `appearance/shell.css` | `data-kw-breakpoint`、`data-kw-region-density` 事实属性 | 窄端表格、页签、底栏、让位规则 |
| 底座控件基线 | [`platform/frontend/primitives/base-primitives/`](../../../../../frontend/primitives/base-primitives/) | surface / button / row 三类原语，只消费语义令牌 | 外壳结构控件 |

## 已声明的契约事实

- 三档断点封闭枚举为 desktop / tablet / mobile；最小宽与参考视口（桌面、平板、手机逻辑分辨率）只在 layout-tracks 一份。
- 抽屉盒子宽度与上下内边距由契约常量给出，`shell.css` 只消费；两边一致性由 `mobile-carrying.test.ts` 守。
- 减动效：过渡只在 `prefers-reduced-motion: no-preference` 下声明；动效种类由布局声明写入 `data-kw-motion` 驱动。

## 缺口（契约缺位如实记）

- **无组件级交互安全尺寸令牌**：触控目标下限只在外壳几何令牌与槽位 presentation 声明里；组件触发件未复用，表格复选框低于下限。
- **组件自有断点未接入**：dialog、级联下拉的 appearance CSS 自写窄端媒体查询，未消费断点词汇。
- **平板收口无契约口径**：侧栏收成图标轨还是保留文字侧栏，目前由各布局档 tablet 覆盖各自决定，契约没有统一规则。
- **无障碍断言集不完整**：现有断言覆盖抽屉与部分组件的角色、名称、焦点；对比度、焦点环、全局键盘顺序尚无独立检查。
