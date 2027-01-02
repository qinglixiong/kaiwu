# 应用运行时（application-runtime）

导航：[平台基础建设域总索引](../README.md)。

本轮只建 README：职责与依赖，未展开设计与验收。

## 职责

装配应用形态：把渲染形态（renderMode）× 宿主（host）× 客户端（client）× 渲染框架（renderer）声明成一个组合行，按组合键解析对应策略；未登记组合当场抛错，保留位组合被拦下。

## 位置与现状

组合表在 [`platform/app/app-shapes`](../../../../app/app-shapes)：现役六个组合行（`ssr-react`、`static-react`、`csr-react`、`ssr-vue`、`static-vue`、`csr-vue`），策略实现来自 [前端运行时](../frontend-runtime/README.md) 的 render-modes / hosts / clients / renderers。

## 依赖

- 前端运行时提供各维度的策略实现；本域只做维度组合登记与解析。
- 应用装配契约以 [ADR-20261230 应用装配契约](../../../decisions/adr/ADR-20261230-应用装配契约.md) 为准。

## 不做什么

- 不管外壳几何、布局分区、主题、密度与响应式断点，这些归前端资产层。
- 不实现渲染策略本身，只引用前端运行时已登记的策略。
