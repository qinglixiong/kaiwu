# ARCHITECTURE：外壳层结构与边界

> 事实定位与差异记录归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；契约入口与字段归 [CONTRACTS.md](CONTRACTS.md)。

## 一、两个正交维度

- **几何族**：`platform/frontend/shells/forms/region-1/`（region-2 … region-6 同构），回答「这套壳有哪些常驻容器位、各档怎么摆」。六族共享同一套声明模型，不对应六套装配代码。
- **实现位**：`platform/frontend/shells/implementations/<id>/`，回答「谁把声明跑起来」。现役 `partition`；`console`、`topnav` 为保留位。
- DOM 承载形态（native / web-component / iframe）落在 `platform/app/shell-adapters/`，属运行时层；本层只在族声明的 `adapter` 字段引用它，适配器代码不引用任何族 id。

## 二、链路（声明 → DOM）

1. `form.json`：区域候选池、槽位 provided/unsupported、壳能力位、档位清单与默认档。
2. `layouts/<id>.json`：`grid`（areas / 列轨 / 行轨）、`tablet` / `mobile` 覆盖、`mainContainer`、`containers`（容器 → 槽位条目与顺序）、`degraded`（顶替）、`appearance`、`motion`。
3. partition 解析与求值：`partitionLayoutOf` 解析声明；`geometry.ts` 求栅格与区预算；`evaluation.ts` 求落区、形态、段位、序位与共享预算。
4. 装配与绑定：`assembly.ts` 把结论按区分桶；`bindings/react.ts`、`bindings/vue.ts` 是模型 → DOM 的唯一渲染路径。
5. DOM 骨架固定：区 `<section data-kw-region>` → `leading / body / trailing` 三段 → 槽位节点 `data-kw-slot`；几何以内联 `grid-template-*` 与区节点 `gridArea` 落到根/区节点。

## 三、职责边界

- 外壳层持有：容器组成、槽位落区与顺序、段归属缺省、呈现形态选择、断点几何收敛、槽位能力声明。
- 外壳层不持有：导航条目与页面清单、业务路由与权限判断、产品数据、颜色值、控件内尺寸。
- 槽位字典与能力位归 01 Slot & Capability 层；轨道类型契约归 03 Layout 层；本层只引用，不重定义。

## 四、不得清单

- 声明里不得出现导航条目文案、页面清单、`route` / `href` / `items` 自由字段、业务数据或权限判断。
- 不得在 16 个封闭槽位枚举之外自造槽位 id；族声明不得改写槽位定义。
- 非测试代码不得按 `region-N` 族名或档位 id 分派业务分支；族间差异全部由声明数据 + 同一求值器承接。
- 不得为某一族另建专属 DOM 子树；区内部三段骨架对所有档位共用。
- 保留位 `console` / `topnav` 不得进活跃装配、预览分派与回退表。
- 声明层不得写颜色值；外观语汇只引用 `profile` / `density` 令牌集名。

## 五、与上下层的关系

- 上游 [01 Slot & Capability](../01-slot-capability/README.md)：16 槽位封闭字典、槽位能力要求与承载位定义；外壳落区与形态选择都建立在这份字典上。
- 下游 03 Layout：几何求值在 `partition/src/evaluation.ts`、`geometry.ts`；轨道模型契约为 `layout-tracks`，断点与窄端承接归 03 与 07。
- 运行时消费：`platform/app/shell.ts` 装载声明，`renderers/*` 与 `clients/*` 接线绑定；应用层不感知族内实现细节。
