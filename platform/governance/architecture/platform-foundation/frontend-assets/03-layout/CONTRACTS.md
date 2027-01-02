# 契约入口与字段

> 实现现状与漂移记录归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；本文件只列契约面、关键字段与消费方。

## layout-tracks

- Schema 标识：`kaiwu.layout-tracks/1`；契约包 [`platform/public/contracts/layout-tracks/`](../../../../../public/contracts/layout-tracks/)。
- 事实源：`src/index.ts`（轨道策略、断点与宽档词汇、求解纯函数）；对外类型面 `contract.d.ts`；测试 `tests/layout-tracks.test.ts`。
- 轨道策略封闭枚举：`fixed / flex / auto / bounded / capped`；宽档 `narrow / medium / wide / fluid`；断点 `desktop / tablet / mobile`。
- 求解纯函数：`validateLayoutTracks`、`layoutTrackCss / layoutTracksCss`、`layoutTrackIsFlexible`、`resolveLayoutTracks`、`resolveLayoutRegions`、`layoutBreakpointOf`、`layoutWidthStepPx`。
- 阈值常量：`LAYOUT_WIDTH_STEP_PX`、`LAYOUT_BREAKPOINT_MIN_WIDTH`、`LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT`、`LAYOUT_GAP_PX`。

### 关键字段

- `LayoutTrack`：`fixed` 取 `px`；`flex` 取 `weight` 与可选 `min`；`auto` 可取 `min`；`bounded` 取 `min / max`；`capped` 取 `max`。
- `LayoutRegionRect`：区 `id`、`x / y / width / height`、`columnSpan / rowSpan`；跨列跨行取行列包络，与 CSS `grid-area` 语义一致。
- `LayoutGridSize`：容器 `width / height`，可选 `gap`。

### 消费方

- `platform/frontend/shells/implementations/partition/src/geometry.ts`：栅格轨道 CSS、区预算像素矩形、容器序位。
- `platform/frontend/shells/implementations/partition/src/breakpoint.ts`：档级最小宽与断点判定。
- `shell-layout` 契约的 `ShellGrid` 直接引用 `LayoutTrack`。

## shell-layout

- Schema 标识：`kaiwu.shell-layout/3`；契约包 [`platform/public/contracts/shell-layout/`](../../../../../public/contracts/shell-layout/)。
- 事实源：`src/index.ts`；对外类型面 `contract.d.ts`。
- 解析纯函数：`validateShellLayoutAlgorithm`、`resolveShellAlgorithm`（参数档展开，链最多四层、不成环）。

### 关键字段

- `ShellGrid`：`areas`、`columns`、`rows`，轨道类型来自 layout-tracks。
- `ShellLayoutAlgorithm`：`id`、`mainContainer`（必须落在本档 `areas`）、`appearance`（`profile` + 可选 `density`）、`grid / tablet / mobile`、`containers`、`degraded`、可选 `motion`、`source`。
- `ShellLayoutSlotEntry`：`slot`、可选 `section`（`leading / body / trailing`）、`anchor`、`presentation`；数组下标即区内顺序。
- `ShellLayoutAppearance`：`profile` 封闭枚举七项；`density` 取 `comfortable / standard / compact`。

### 消费方

- `platform/frontend/shells/implementations/partition/src/declaration.ts`：解析外壳族声明与各档算法。
- `platform/frontend/shells/implementations/partition/src/assembly.ts` 与求值器：按算法归桶槽位、取几何与外观密度。

## 缺口（契约层如实登记）

- `shell-layout` 未进[资产版本清单](../../../../standards/资产版本清单.json)，包内无 `tests/`；登记与测试补齐前不按已可用资产写。
- 布局算法的几何求值实现不在契约包内，挂在 `partition` 实现资产上；契约只冻结声明形状与校验口径。
