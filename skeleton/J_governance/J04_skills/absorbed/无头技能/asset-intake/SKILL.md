---
name: asset-intake
description: 从旧项目/外部组件收编资产时使用；负责只读甄别、分类、抽决策、重写绑定、验证登记与淘汰旧路径。
---

# 旧项目收编

## 先定边界

1. 旧项目只读；先看许可证与血统。许可不明只作参考（reference-only），不搬代码。
2. 先分类：token / theme / primitive / component / recipe / page-template / shell / layout / 模块声明（product）/ 后端实现（backend）。页面不能当组件收。
3. 先写资产护照：身份、层、血统、契约、token 边界、a11y、响应式、数据、测试、文档、版本。
4. 从业务上升到骨架前，先写出第二个真实使用方；写不出就留在业务。

## 抽决策，不搬皮肤

1. 颜色/间距/字号/圆角 → primitives + semantic；组件只绑角色。
2. 长相 → `foundation/kernel/design/components/<组件>/<方案>`；行为 → Ark/原生语义；组合 → `foundation/frontends/web/react/ui/recipes`。
3. 页面模板只声明 ListDefinition/字段/动作，不画表壳、分页、抽屉。
4. 外壳几何只进 shell contract，由生成投影出 CSS。

## 重写与验证

1. 用我们的 token/引擎按契约重写，不复制不明代码。
2. 跑 `node verify.mjs`、`node --test`、`tsc`、`vite build`；资产护照由 `modules` 检查把关。
3. 删除可选 feature/旧路径后构建仍通过。
4. 进注册表；改 `shell.config.ts` 切换；旧实现稳定后删除，Git 跟踪。

## 停止

- 许可不明、血统不明、无法独立验证：停止并请求裁决，不进入资产库。
- 只参考长相/交互时，抽契约后从零实现；不搬 CSS/组件代码。
