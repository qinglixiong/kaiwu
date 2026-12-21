# recipes/ — 配方（组合基层，不算组件）

- CommandPalette = Dialog + Input + 过滤列表（Empty 兜底）
- Confirm = Dialog + Button（danger/loading 插槽）
- BatchBar = Surface + Badge + Button（count>0 才出现）
- Approval = Surface + Badge + Button + Stack（审批三态）
- ManagedTable = 视图条（有 `views` 时：内置+用户视图 Tabs + 已自定义/恢复 + ＋另存为视图 / ⋯重命名·设为默认·删除）+ Toolbar（搜索/主筛选/筛选面板｜显示｜导入导出｜主操作）+ FacetBar + Table/Cards + 底栏（Pagination + 每页条数选择，或 `loadMore` 加载更多）（`foundation/kernel/domain/table-view.ts` 管视图快照/用户视图/本机偏好，`foundation/kernel/domain/table-filter.ts` 管筛选，`foundation/kernel/domain/table-model.ts` 管多键排序/分组小计）；客户端排序与分组都在分页前执行（分组按整组装页）；显示弹层 `ViewSettingsPanel` 含行高/排序规则管理（隐藏列标注、方向/优先级/移除）/分组选择/字段搜索/批量显隐/拖拽与 Alt+↑/↓ 重排/多列左右固定/列宽语义档与表头拖拽/双击自适应（`onColumnResize`）；`onQueryChange` 载荷含 `sort: SortRule[]` 与 `groupBy`；筛选面板支持操作符（等于/包含/区间/为空）、全部/任一满足条件组、选项搜索与按当前查询实时计数，multi 按值 chips 逐值删除；导入声明 `importCsv`（列映射/解析/校验→`ImportCsvDialog` 预览/错误行/只提交有效行，旧 `onImportCsv` 原始矩阵兼容）与导出 `exportCsv`（可见列+`exportValue` 同步 CSV、多口径菜单；`async` 适配器走 `ExportJobDialog` 提交/轮询/进度/取消/重试/下载，契约在 `table-import.ts`/`table-export.ts`）；勾选支持跨页保留、表头全选当前页（半选 indeterminate）、Shift+点击行区间选择、批量条「选择全部 N 条结果」（筛选结果全量；服务端已加载全量同步全选，未加载全量且声明 `loadResultKeys` 时按当前查询异步取全部 id，不伪造未知行）与清空；服务端模式新增 `serverGroups`（远端分组/小计与组内行，直接渲染组头并汇总当前页 rows；仅分组时传入）与 `loadMore` 组游标加载更多，`ListPage` 透传 `total/onQueryChange/serverGroups/loadMore/loadResultKeys/selectable/batchActions` 与 `viewPrefsAdapter`（本机缓存先渲染 → 远端 `load` 权威覆盖 → 云端无记录迁移本机已有视图 → 加载中编辑记脏不覆盖并补写；`save` 失败保留本机重试）；服务端未加载全量时同步导出只提供「导出当前页（N 条）」；行键盘导航由 `useTableRowNav` 注入 `rowProps`（行级 roving focus，↑↓/Home/End/PageUp/PageDown，Enter 详情，Space 勾选）；加载态 `.hs-table-skeleton` 骨架屏（`aria-busy`/`role=status`），空态区分无数据/无筛选结果/无搜索匹配；触控/≤767px 目标≥44、批量条吸底；`Table` 增加 `selectLabel` 可访问名与排序按钮完整可访问名
- FilterPanel / FacetBar = Ark Popover + Button/Switch 的「筛选」收纳面板与已生效条件条（字段声明来自 `foundation/kernel/domain/table-filter.ts`，选项可带 `count` 计数角标；FacetBar 的条目由 `activeFilterFacets(fields, applied)` 投影，一行不换行、多了横滚、逐项可删；筛选一律走声明，不接受任意插槽塞工具栏）
- ViewSettingsPanel = Ark Popover 的「视图设置」分组弹层（行高分段 + 排序规则 + 分组 + 字段列表：勾选显隐/列宽档/固定/上移下移 + 全部显示 + 恢复默认）
- ImportCsvDialog = Dialog + Table（前 100 行预览/只看错误行）+ 摘要徽标 + 取消/确认（有效行数）；原始矩阵模式兼容旧导入
- ExportJobDialog = Dialog + Badge + progress + 取消任务/重试/下载 CSV（异步导出任务状态机）
- FormDialog = Dialog + Field 网格 + 取消/提交（列表页新增/编辑弹层；表单不进摘要）
- QuickCreateRow = 表格空行快录（提交成功清空、错误就地显示，不弹层）
- EditableTable = Table + 格内编辑（quick-edit 走 Dialog 确认层、entry 走草稿/错误态）
- EntityPage = 配置驱动的实体页（新增/编辑走 FormDialog、删除走 Confirm、formError 内联）
- PageShell / Section / Grid / Stat = 页面骨架、分区、网格与指标卡（页面零内联）

配方只做组合与业务插槽，不持有令牌、不新增裸样式。
结构类（hs-cmd*/hs-batchbar*/hs-filter-*/hs-view-settings-*/hs-import-*/hs-export-*）归 frontends/web/react/ui/state.css 全局一份；表格专属结构类（hs-selection-bar*/hs-table-skeleton*/hs-managed-*）归 `foundation/frontends/web/react/ui/managed-table.css`；表壳组件（Table/EditableTable）的视觉规则归 `foundation/kernel/design/components/table/classic/look.css`；配方文件不内联 <style>。
