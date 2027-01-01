# shell-slots — 标准语义槽位与布局绑定契约

`kaiwu.shell-slots/2` 定义 Kaiwu 应用外壳的**固定语义槽位词典**、**布局声明**与**切换预检**。它解决的是“槽位放什么语义内容”与“布局把槽位放在哪个物理区域、以什么形态呈现”分离的问题。

## 核心模型

1. **语义槽位固定**：16 个槽位（`project-switcher` / `brand` / `search` / `notifications` / `help` / `settings` / `user-menu` / `overlay` / `primary-nav` / `secondary-nav` / `topbar` / `tabs` / `page-header` / `main` / `detail-panel` / `footer`）跨项目、跨布局使用同一名称与同一语义。`primary-nav` 永远是主导航树，不叫 `rail`；`rail` 只是某套布局的物理区域名。
2. **物理区域由布局声明**：布局声明自己的 `regions`（例如 `side`、`header`、`tabstrip`、`content`、`bottom`、`overlay`、`drawer`），区域只是结构容器，不承诺一定放什么。每个区域的 `role` 带一套跨布局共用的排布语义（`SHELL_REGION_ROLE_PLACEMENT`）：`inline` 参与主排列（`side` 独占一列纵铺，其余行区逐行堆叠），`floating` 叠在主排列之上并按 `edge` 贴边（`overlay` 贴末端、`drawer` 贴起点）。展示层据此画区域骨架，不必为每套布局写特例；布局装配用同一个区域标识打 `data-region`，声明与运行时可以对上账。
3. **绑定由布局声明**：每个 `provided` 槽位用 `binding` 声明落点：`{ region, presentation, anchor, order? }`，可按 `desktop` / `tablet` / `mobile` 覆盖 `default`。`anchor` 是活样例 DOM 的 `data-kw-slot` 标记值（默认等于槽位 id，一个节点可承载多个槽位），由平台外壳装配时打标，`validateShellLayout` 强制 `provided` 槽位的 `binding.default.anchor` 齐备；资产中心据此直接定位槽位，不再手写第二份选择器字典。同一个 `primary-nav` 可以在五区布局中绑定到 `side / side-panel`，在顶栏布局中绑定到 `header / menubar`，在手机断点绑定到 `drawer / drawer-list`；业务模块与页面只贡献同一份导航树语义模型，不感知具体落点与形态。
4. **能力状态显式**：每个槽位与固定壳能力必须声明 `provided` / `degraded` / `unsupported`。`degraded` 必须给出 `target` 与 `mode`，且最终解析到 `provided`；不得静默降级。平台底线槽位（`BASELINE_SLOTS`）与底线能力（`BASELINE_FEATURES`）不允许最终落到 `unsupported`。
5. **切换预检**：`preflightShellSwitch(targetLayout, profile)` 按项目页面声明的 `requires` / `requiresFeatures` 校验目标布局，不满足时返回 `unsupported-slot` / `unsupported-feature` 等明确诊断；显式降级出现在 `warnings` 中。

## 公开接口

- 词典：`SHELL_SLOT_IDS`、`SHELL_SLOT_DEFINITIONS`、`SHELL_GROUP_DEFINITIONS`、`BASELINE_SLOTS`、`SHELL_FEATURES`、`BASELINE_FEATURES`、`SHELL_BREAKPOINTS`、`SHELL_REGION_ROLES`、`SHELL_REGION_ROLE_PLACEMENT`、`SHELL_SLOT_ANCHOR_ATTRIBUTE`
- 类型：`ShellLayoutDeclaration`、`ShellRegionDefinition`、`ShellSlotCapability`、`ShellSlotBinding`、`ShellSlotPlacement`、`ShellFeatureCapability`、`ShellProjectProfile`、`ShellPageRequirement`
- 纯函数：`validateShellLayout`、`resolveShellSlot`、`placementFor`、`slotsInRegion`、`preflightShellSwitch`、`slotAnchorSelector`

## 最小布局声明示例

```json
{
  "schema": "kaiwu.shell-slots/2",
  "layout": "topnav",
  "version": "0.1.0",
  "title": "顶栏 + 内容区布局",
  "regions": [
    { "id": "header", "label": "顶栏带", "role": "header" },
    { "id": "content", "label": "内容区", "role": "content" },
    { "id": "overlay", "label": "浮层区", "role": "overlay" }
  ],
  "slots": {
    "primary-nav": { "state": "provided", "binding": { "default": { "region": "header", "presentation": "menubar" } } },
    "topbar": { "state": "provided", "binding": { "default": { "region": "header", "presentation": "action-band", "order": 20 } } },
    "main": { "state": "provided", "binding": { "default": { "region": "content", "presentation": "page-body" } } }
  }
}
```

完整声明必须覆盖全部 16 个槽位与 12 个壳能力；实际示例见 `platform/frontend/shells/implementations/console/appearance/capabilities.json`（五区布局）与 `platform/frontend/shells/implementations/topnav/appearance/capabilities.json`（顶栏 + 内容区布局）。

## 边界

- 本包只含纯数据、校验与预检，不依赖 DOM、Node、框架或任何具体布局/后端适配器。
- 布局负责呈现形态，但槽位语义载荷归业务与契约定义；页面不得把布局专属 HTML 结构当作跨布局接口。
- 契约包可整体移除；前端布局若消费本契约，应在自身 README 声明依赖并由平台组合根注入。