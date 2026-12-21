# foundation/frontends/web/react/ui — 组件绑定层（React）

这是组件绑定层，不是壳。壳负责摆放；这里把引擎行为 + 设计图纸/令牌组合成我们的组件 API。换框架 = 加 `foundation/frontends/<框架>/` 再写薄绑定；Ark 的 React/Vue/Solid/Svelte 包共享同一 Zag 状态机，行为不重写，图纸不改。

## 引擎

- 复杂行为件 → `@ark-ui/react`（Zag 状态机，MIT）。
- 原生语义件 → 原生元素（浏览器即引擎）。
- 上游风险兜底：MIT fork 权；绑定层隔离保证换引擎只动绑定。

## 当前内容

- `components/`：基层组件；清单见 `foundation/frontends/web/react/ui/registry.json` 与 `llms.txt`。
- `recipes/`：组合配方（CommandPalette、Confirm、BatchBar、ManagedTable 等）。
- `page-templates/`：整页起点（ListPage / FormPage）。
- `specs.ts`：长相对照表；按 `shell.config.ts` 的 `design.uiSpecs` 选择。
- `registry.json` / `component-api.json` / `llms.txt`：生成投影（build-docs / build-component-api），勿手改。
- `state.css`：状态映射全局唯一一份（`data-state` → 令牌色）。
- `theme.ts`：主题运行时（写 `data-tokens` / `data-theme` / density / texture）。
- 验收台：资产库（导航进入 `/assets`），演示面住 `foundation/frontends/web/react/demo`。

## 铁律

- 不内联键盘/焦点/ARIA；行为交引擎或原生语义（`design` 检查）。
- 不 import `projects/cockpit` / `foundation/backends` / `foundation/deploys`，不 import `shell.config.ts`；配置由组合根用 `UiSpecProvider` 注入（`architecture` 检查）。
- 样式只写 `var(--hs-*)`；手写 CSS 禁裸色/裸 px（`design` 检查），TSX 零静态内联（`design` 检查）。
- 新增件先 `node foundation/tools/find-component.mjs recommend "用途词"`；无命中才走 `asset-release` 五步。
- 组件是资产，壳是耗材；模块视图（`projects/<项目>/modules/<面>/<模块>/pages`）只从 ui 取件。
