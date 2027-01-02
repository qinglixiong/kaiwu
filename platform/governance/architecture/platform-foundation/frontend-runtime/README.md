# 前端运行时（frontend-runtime）

导航：[平台基础建设域总索引](../README.md)。

本轮只建 README：职责与依赖，未展开设计与验收。

## 职责

把前端资产装配成可运行的页面外壳与客户端入口：按应用形态选择渲染时机、宿主运行时、客户端运行时与渲染框架，产出可挂载的页面结果。

## 位置与现状

- 渲染器（框架绑定）：[`platform/app/renderers`](../../../../app/renderers)，现役 `react`、`vue` 两个实现目录。
- 客户端运行时：[`platform/app/clients`](../../../../app/clients)，`react`、`vue` 与 `shell-controller.ts`。
- 宿主运行时：[`platform/app/hosts`](../../../../app/hosts)，`node-http`、`static-export`、`worker`。
- 渲染形态：[`platform/app/render-modes`](../../../../app/render-modes)，`ssr`、`csr`、`static`。
- 形态组合登记与解析归 [应用运行时域](../application-runtime/README.md)。

## 依赖

- 前端资产七层（槽位、外壳、布局、主题令牌、组件、交互行为、响应式无障碍）的公开契约，见 [frontend-assets](../frontend-assets/README.md)；本域只装配，不生产资产。
- 其余公开契约包位于 [`platform/public/contracts`](../../../../public/contracts)。

## 不做什么

- 不定义槽位、外壳几何、布局分区、主题令牌或组件实现，这些归前端资产层。
- 不实现 Kaiwu 业务页面；业务模块在 [`platform/modules`](../../../../modules/)。
- 不决定数据库、身份、网络等后端接入，走后端域与适配器位。

背景与边界：[Kaiwu目标架构](../../Kaiwu目标架构.md)、[仓库目录与模块职责](../../仓库目录与模块职责.md)。
