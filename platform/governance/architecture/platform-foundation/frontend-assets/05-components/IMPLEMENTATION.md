# 磁盘现状与代码-文档差异

> 本文件只写代码里现在真实是什么、在哪；目标与完成态归 [TARGET.md](TARGET.md)，契约缺口归 [CONTRACTS.md](CONTRACTS.md)。核对基准为施工 worktree，未跑构建、未做 git 写操作。

## 一、资产与成熟度

- 组件包目录：`platform/frontend/components/`，11 个包（清单见 [README.md](README.md)）；`components/tests/` 是共享皮肤测试目录，不是组件包。
- 原语包：`platform/frontend/primitives/base-primitives/`，三份 CSS（surface / button / row），无外部依赖。
- 11 个组件包与 `base-primitives` 在[资产版本清单](../../../../standards/资产版本清单.json)中的 maturity 全部为 `in-progress`；层状态按此现算为 `in-progress`。
- 每个组件包齐备 `contract.d.ts`、`manifest.json`、`version.json`、`.capability.json`、`tests/`；10 个包有 `appearance/look.css` 与 `views/<id>.json`。

## 二、令牌遵守现状（静态核对）

- 组件 appearance CSS 共 10 份：hex 颜色字面量 0 处、`rgb()` 0 处、`var(--kw-*)` 引用 493 处；颜色侧守令牌成立。
- 尺寸侧不守令牌：24 处 px 中 1 处在 `tabs/appearance/look.css` 注释内，23 处为声明。典型位置：
  - `table/appearance/look.css`：选择列 `width: 40px`、复选框 `16px`，低于 24px 触控下限。
  - `dialog/appearance/look.css`：弹层宽 `360/560/760px`；`@media (max-width: 768px)` 自有断点。
  - `select/appearance/look.css`：菜单 `max-block-size: 260px`。
  - `cascade-dropdown/appearance/look.css`：`max-width: calc(100vw - 24px)`；`@media (max-width:720px)` 自有断点。
- 自有断点（768px / 720px）未消费外壳断点契约；组件层无独立触控目标令牌。

## 三、绑定现状

- 11 个包的 `index.ts` 均导出 React 绑定；Vue 绑定仅 `select` 从公开入口导出。
- 其余 10 包的 `src/bindings/vue.ts` 实现与对应 Vue 绑定测试存在，但未在 `index.ts` / `contract.d.ts` 公开面导出。

## 四、代码与既有口径差异（以代码为准）

1. **组件数量**：旧口径「12 个组件」与代码不符；磁盘上是 11 个组件包，第 12 项是共享 `components/tests/` 目录，不算组件。
2. **外观资产覆盖**：共享皮肤测试注释称每个组件都有独立外观资产；`cascade-nav` 实际无 `appearance/` 目录，也无 `views/` 预览声明。
3. **半套 Vue 绑定**：button 等 10 包存在未导出的 Vue 绑定实现与测试，契约面只暴露 React；与「第二官方绑定」目标的差距见 [TARGET.md](TARGET.md)。
4. **原语契约描述陈旧**：`base-primitives/appearance/contract.json` 写的前缀是 `hs-*`，代码实际类名 `kw-*`、变量 `--kw-*`；描述未随代码更新。
5. **审计口径复核**：「10 份组件 appearance CSS」与磁盘一致——缺外观样式的正是 `cascade-nav`。
