# 分区外壳（partition）

平台要支持的 **13 种外壳级布局**由这一套声明驱动：一条布局只说「有哪几个区、各占哪块格子、格子按什么尺寸策略排」，槽位落区与呈现形态按区域集合推导，几何按断点从同一份声明收敛。新增第 14 种布局只要补一条 `regions + grid`，不用碰渲染代码。

## 布局清单

| # | id | 长什么样 |
|---|---|---|
| 1 | `full-canvas` | 只有主内容区 |
| 2 | `header-content` | 顶带压在主内容区之上 |
| 3 | `sidebar-content` | 左侧通高侧区 + 主内容区 |
| 4 | `rail-content` | 窄图标条 + 主内容区 |
| 5 | `rail-panel-content` | 图标条 + 二级面板 + 主内容区 |
| 6 | `header-sidebar-content` | 侧区通高占左上角，顶带只横在内容列上 |
| 7 | `header-full-sidebar-content` | 顶带通宽占左上角，侧区从顶带之下起 |
| 8 | `header-sidebar-content-footer` | 在第 6 种基础上补一条底带 |
| 9 | `header-tabs-content` | 无侧区，顶带下加页签带 |
| 10 | `header-tabs-sidebar-content-footer` | 五区完整形态（等价现网驾驶舱） |
| 11 | `header-content-bottomnav` | 主导航落到底带，只放图标入口 |
| 12 | `sidebar-content-panel-footer` | 侧区 + 内容 + 底部面板 + 通宽状态栏 |
| 13 | `header3-sidebar-content-footer` | 菜单栏、选项栏、页签带三层上带 + 侧区 + 底带 |

## 判定口径

**只有外壳级才算布局**：主内容区唯一，副内容区按方位（上／下／左／右）与层数常驻。

不算布局的四类：

- 页内右检查器、页内底部详情栏 —— 只在某些页面出现，属页面布局的从区
- 右侧浮层 —— 不占常驻空间，是槽位的浮层形态
- 手机抽屉 —— 是断点形态，不是新布局
- 内容区留不留边距、侧栏宽度档位、主题 —— 是参数

## 槽位推导

16 个语义槽位不在这份声明里逐条重复写，按区域集合推出：

- **主导航**：侧区 > 底带 > 顶带 > 内容。落在侧区是 `side-nav-tree`，落在底带是 `bottom-nav-icons`，落在顶带是 `header-nav-button`——形态由区域能给的空间形状决定。
- **品牌 / 账号**：顶带优先，其次侧区，都没有就浮在内容区。
- **页签**：有页签带落页签带，没有就降级进主内容。
- **底栏**：有底带落 `status-bar`，没有就降级到主内容。
- **详情栏**：一律降级到主内容——它是页面布局的事，外壳不占常驻副区。
- **浮层**：不占格子，渲染为覆盖层。

每份声明都必须覆盖全部 16 个槽位，缺一个装配期就报错。

## 轨道与几何

`grid` 的 `columns` / `rows` 不是手写像素串，而是 `kaiwu.layout-tracks/1` 的五档尺寸策略（固定 / 弹性 / 内容自适应 / 上下界 / 上限），与 CSS Grid 的标准轨宽函数一一对应：

```json
"columns": [{ "kind": "fixed", "px": 232 }, { "kind": "flex", "weight": 1, "min": 320 }]
```

- 含主内容区的那一列是 `flex` 且带下限 320（中档宽度）：窗口变窄时内容区先不缩到 320 以下，溢出由固定侧栏撑住，而不是把表格挤成一列字。
- 几何只有一套来源：`geometry.ts` 用 `layoutTracksCss` 出给浏览器的 CSS，用 `resolveLayoutRegions` 出像素矩形；资产中心与测试读同一份求解，不会一个说 232、一个说 240。

## 断点

不做第二套声明。窄屏把可抽屉区（`drawerRegions`）从每层摘掉，剩下的层按原顺序排成一列——侧区走抽屉后不该再占着 232px 空白列。三层上带在手机上压成两层，用显式 `mobile` 覆盖。平板档形态没声明 `tablet` 时先沿用桌面轨道：侧栏 232 → 64 这类收窄要连带切区域密度档，属下一批的折叠档，不在几何层硬缩。

## 与 console / topnav 的关系

**布局是形态，外壳是实现。** 每种形态在 `shells/forms/<id>/` 下就是一个资产（`form.json` 声明 + `manifest.json` 里 `preview.renderer` 写归属），实现放在 `shells/implementations/` 下：13 种形态里「顶栏 + 页签 + 侧栏 + 内容 + 底栏」由 `console` 实现，其余 12 种由本包（`partition`）的分区渲染器实现；`topnav` 目前没有承载任何形态，是实现位的保留位。`shells/registry.ts` 负责审计归属。所以应用选布局时选的是形态，换实现不影响业务页面。

## 登记

- `shells/forms/<id>/form.json`：每种形态的 `kaiwu.shell-slots/2` 声明 + grid（在 `shells/forms/`，不在本包目录内；归属写在该目录的 `manifest.json.preview.renderer`）
- `shells/registry.ts`：形态与实现的目录约定与不变量，归属关系以此为准
- `appearance/capabilities.json`：默认形态（第 10 种）的完整声明，供外壳投影读取
- 资产清单由 `platform/tools/asset-catalog.ts` 生成，不手改
