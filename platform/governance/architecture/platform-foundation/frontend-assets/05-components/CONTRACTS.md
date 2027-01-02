# 契约入口与缺口

> 本文件只写 owner 契约入口、关键字段、消费方与缺口；结构与边界归 [ARCHITECTURE.md](ARCHITECTURE.md)，磁盘现状归 [IMPLEMENTATION.md](IMPLEMENTATION.md)。

## 一、契约入口

- 每个组件包的对外类型面是包内 `contract.d.ts`；公开入口 `index.ts` 按 `manifest.json` 的 `publicSurface` 导出工厂、控制器/选择器与绑定工厂。
- 资产身份、契约面标记、可移除性登记在 `.capability.json` 与 `version.json`；版本、成熟度与 `contractSurface` 的唯一事实源是[资产版本清单](../../../../standards/资产版本清单.json)，文档不抄版本字面量。
- 原语包 `base-primitives` 的契约面是 `contract.d.ts` 导出的原语 CSS 文件清单，不定义组件 API。

## 二、契约关键字段（各包同义，字段名以各 `contract.d.ts` 为准）

- **Props**：变体/语气/尺寸枚举、禁用/加载/只读/错误态、原生表单属性与 `data-*` / `aria-*` 透传；可访问名称（`aria-label`）是必填或显式声明项。
- **状态**：controller / reducer / 选择器表达状态机；`getState` / `setProps` / `dispatch` 形状由各包行为接口定义，状态转换可在无头层单测。
- **事件**：变更、开合、选择等回调（如 `onChange`、`onOpenChange`）；事件载荷只带业务所需字段，不暴露宿主节点。
- **宿主绑定 API**：`React*Api` / `Vue*Api` 接口声明 `createElement`（及必要的 `useRef` / `useEffect` / `useSyncExternalStore`）；绑定工厂注入该接口，不静态 import 框架。
- **VNode 形状**：`{ tag, props?, children? }` 为组件工厂返回的框架无关节点；绑定层负责转成宿主节点。

## 三、消费方

- 预览宿主按 `views/<id>.json` 渲染公开入口；外壳槽位与应用客户端经 `index.ts` 装配；`view-runtime`、`view-bindings` 为公共运行时底座。
- 浮层触发状态复用 `trigger-contract`（关闭白名单、pinned/hover 三态），该契约不在本层登记，归属见 06 Interaction 层文档。

## 四、契约缺口（如实记录，不冒充已闭合）

- 组件层没有独立的触控目标令牌：触发件下限只在令牌基线与槽位 presentation 声明里，组件触发件未统一绑定；现存低于下限的实例见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。
- 组件断点未接入外壳断点契约：媒体查询由组件 CSS 自写，与外壳断点体系的一致性没有断言。
- 绑定公开面不齐：Vue 绑定除 `select` 外留在 `src/bindings/`，未从 `index.ts` / `contract.d.ts` 导出；半套绑定在契约面可见。
- 合法 props / 非法值 / 默认值的校验目前由各包 `tests/` 守护，没有跨包统一的组件契约枚举注册表。
