# A05_compute · Table 纯计算内核契约

> 归属：`client-runtime/A05_compute/src/table/`（`#a05` 公开面导出）。  
> 性质：纯函数、零 DOM、零框架、零 IO；供 A03/A02/A01 消费，不反向依赖外层。

## 状态切片（可序列化）

```js
{
  sorting: [{ field: 'amount', dir: 'asc' }],
  columnFilters: { status: { operator: 'equals', value: 'paid' } },
  globalFilter: '',
  pagination: { pageIndex: 0, pageSize: 20 },
  rowSelection: { mode: 'multiple', selectedKeys: [], anchorKey: null },
  columnVisibility: { internalNote: false },
  columnOrder: ['orderNo', 'customer'],
  columnSizing: { customer: 220 },
  columnPinning: { start: ['orderNo'], end: [] }
}
```

## 纯函数端口

| 模块 | 导出 | 语义 |
|---|---|---|
| `columns.mjs` | `normalizeColumns / resolveColumns / computePinnedOffsets / columnValue` | 列定义白名单校验；按顺序、显隐、列宽、固定解析可见列与固定偏移 |
| `sorting.mjs` | `normalizeSorting / toggleSort / sortRows / sortStateOf` | 多键稳定排序；空值恒排最后；`asc → desc → 取消`；Shift 多键追加 |
| `filtering.mjs` | `normalizeColumnFilters / matchFilterCondition / filterRowsByColumns / filterRowsByGlobal` | 字段间 AND、枚举多选 OR；运算符 `contains/equals/startsWith/endsWith/gt/gte/lt/lte/between/isEmpty/isNotEmpty` |
| `pagination.mjs` | `normalizePagination / paginateRows` | `pageIndex` 从 0 起，越界收敛到合法页 |
| `selection.mjs` | `rowKeyOf / toggleRowSelection / toggleAllPageSelection / selectionSummary` | 按 `rowKey` 跨页保留；Shift 区间只作用于当前页可见 keys；页内全选 |
| `column-state.mjs` | `toggleColumnVisibility / moveColumn / resizeColumn / resizeColumnBy / pinColumn` | 列显隐/顺序/宽度夹取/固定 start·end |
| `query.mjs` | `emptyTableState / normalizeTableState / tableStateSnapshot / applyTableQuery / formatCellValue` | 客户端管线：列筛选 → 全局搜索 → 排序 → 分页；`dataMode: 'server'` 跳过本地计算并透传当前页与 `rowCount` |

## 边界

- 客户端与服务端模式二选一，不混用半手动状态（避免双重排序/双重分页）。
- 不包含行分组、聚合、透视、树形、虚拟滚动、编辑、导出（见组件清单 `planned/unsupported`）。
- 不读主题、不拼 HTML、不存业务规则。