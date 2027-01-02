# 代码现状与差异记录

> 本文件只记代码里现在真实是什么、在哪；目标归 [TARGET.md](TARGET.md)，契约面归 [CONTRACTS.md](CONTRACTS.md)。文档说法与代码不符时以代码为准，差异记在第二节。

## 一、现状定位

- 声明树：`platform/frontend/shells/forms/region-1/`，每族 `form.json`（区域池 + 槽位 provided/unsupported + 能力位 + 档位清单）、`manifest.json`（`preview.renderer = partition`）、`layouts/<id>.json`。
- 规模：6 族 / 29 个布局档；组合数 = 档位数 × 3 断点（desktop / tablet / mobile），即 87 组合；计数口径见 `platform/tools/check-shell-assets.ts` 的 `combinations: layouts.length * 3`。
- 区域池关系：`region-4` 与 `region-5` 九容器逐字相同；`region-3` 池 ⊂ `region-4/5`；`region-6` = `region-5` 池 + `menu` / `toolbar`。
- 现役实现 partition：`src/declaration.ts`（解析入口 `partitionLayoutOf`）、`geometry.ts`（栅格与区预算）、`evaluation.ts`（落区/形态/段位/序位/共享预算）、`assembly.ts`（按区分桶）、`bindings/`（React/Vue 模型 → DOM）、`binding-rules.ts`（能力表与落区规则）、`diagnosis.ts`（诊断归因）、`breakpoint.ts`（三断点与迟滞）。
- DOM 骨架：每区一个 `<section data-kw-region>`，区内固定 `leading / body / trailing` 三段，再落槽位节点；跨档无族专属 DOM 分支。几何以内联 `grid-template-*` 与区节点 `gridArea` 落到根/区节点，CSS 不重算第二套轨道。
- 保留位：`implementations/console/`、`implementations/topnav/` 在登记表 maturity=research；`shells/registry.ts` 审计为 `reserved`。但活跃 React partition 路径 `platform/app/renderers/react/partition-binding.ts` 仍 import console 的绑定工厂、模型与导航模型，并复用其导航、页签、顶栏、面包屑、状态栏呈现组件；Vue 登记表仍列 `topnav`。
- tablet 侧栏口径不一致：`ant-pro` 64、`carbon-side` 48、`vs-code-activity` 48 收成图标轨；`jira`、`mui-drawer`、`vs-code-explorer` tablet 仍为 240 文字侧栏。是「各族持久侧栏」还是「漏配断点」尚未拍板。
- 外观语汇 `profile` 与根密度 `density` 挂在每档 `layouts/<id>.json`，与档位绑死；产品不能跨外壳独立选语汇，也不能独立选全局密度档。
- 硬编码位（共享规则钉死的后台模型）：区内部三段固定；槽位段归属由 shell-slots 内置表查表、族声明不可覆盖；部分能力结论在 `binding-rules.ts` 写死；区域索引按 `axis` / `sticky` 推导；合成声明把 `adapter` 固定为 `native`。
- 契约包：`platform/public/contracts/shell-layout/` 无 `tests/`；未进登记表。

## 二、文档-代码差异（以代码为准）

- partition 包 README「六族与布局」表 region-5 行列了 `jira` 档；磁盘 `region-5/layouts/` 实际为 `ant-pro / compact / standard / vs-code`，无 `jira.json`。
- 同一 README region-3 行未列 `carbon`；磁盘 `region-3/layouts/carbon.json` 存在。
- partition README 登记节写 `kaiwu.shell-slots/4`；`form.json` 实际 Schema 为 `kaiwu.shell-slots/5`。
- partition `contract.d.ts` 头注释称「13 种外壳级布局」；磁盘为 6 族 29 档。
- shell-layout 包 README 与 `forms/README.md` 写 `kaiwu.shell-layout/2`；`contract.d.ts` 与 `src/index.ts` 实际为 `/3`。

## 三、没有把握的点

- 同一产品换壳后页面身份/路由/数据/权限/槽位语义不变，静态读码只能证明结构上分离；真实性需在运行时用同一产品载荷跨档对照。
- SSR 首屏断点口径、窄端区摘除与图标轨密度、复用 console 组件的样式作用域，需真实视口下量测，静态无法量化漂移。
- 一档内槽位单点承载是否需要放开为并列双承载，属产品形态决策；当前声明表达不了镜像导航。
