// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * table 长相「classic」：表格：纯展示内核（列定义驱动、表头排序、行窗口化、三层滚动、固定列、语义列宽、行/值状态）；格内编辑由配方 EditableTable 按 quick-edit / entry 两档场景叠加，基础件不内置编辑逻辑。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * table 长相「classic」：表格：列定义驱动＋表头排序＋行窗口化（虚拟化）。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface TableSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
  virtualization: { rowHeight: string; overscan: number }
}

export default {
  "id": "table-classic",
  "description": "表格：纯展示内核（列定义驱动、表头排序、行窗口化、三层滚动、固定列、语义列宽、行/值状态）；格内编辑由配方 EditableTable 按 quick-edit / entry 两档场景叠加，基础件不内置编辑逻辑",
  "parts": [
    "root",
    "head",
    "headRow",
    "headCell",
    "sortTrigger",
    "bodyFrame",
    "scroll",
    "body",
    "row",
    "cell",
    "empty",
    "tip",
    "footer",
    "spacer",
    "statusCell",
    "statusDot",
    "cellInput",
    "gate",
    "gateDiff",
    "gateBullets",
    "gateError"
  ],
  "states": [
    "sorted-asc",
    "sorted-desc",
    "selected",
    "hover",
    "loading",
    "overflow-start",
    "overflow-end",
    "pinned-start",
    "pinned-end",
    "editing",
    "non-standard",
    "row-saving",
    "row-saved",
    "row-error",
    "invalid",
    "row-hover"
  ],
  "sizes": {
    "rowHeight": "var(--hs-c-table-row-height)",
    "headHeight": "var(--hs-c-table-header-height)",
    "cellPaddingX": "var(--hs-c-table-cell-padding-x)",
    "radius": "var(--hs-c-table-radius)",
    "col_icon": "var(--hs-c-table-col-icon)",
    "col_seq": "var(--hs-c-table-col-seq)",
    "col_op": "var(--hs-c-table-col-op)",
    "col_opIcon": "var(--hs-c-table-col-op-icon)",
    "col_tagSm": "var(--hs-c-table-col-tag-sm)",
    "col_tagMd": "var(--hs-c-table-col-tag-md)",
    "col_tagLg": "var(--hs-c-table-col-tag-lg)",
    "col_amount": "var(--hs-c-table-col-amount)",
    "col_time": "var(--hs-c-table-col-time)",
    "col_date": "var(--hs-c-table-col-date)",
    "col_datetime": "var(--hs-c-table-col-datetime)",
    "col_nameSm": "var(--hs-c-table-col-name-sm)",
    "col_nameMd": "var(--hs-c-table-col-name-md)",
    "col_nameLg": "var(--hs-c-table-col-name-lg)",
    "col_nameXl": "var(--hs-c-table-col-name-xl)",
    "col_textSm": "var(--hs-c-table-col-text-sm)",
    "col_textMd": "var(--hs-c-table-col-text-md)",
    "col_textLg": "var(--hs-c-table-col-text-lg)",
    "col_remark": "var(--hs-c-table-col-remark)"
  },
  "virtualization": {
    "rowHeight": "var(--hs-c-table-row-height)",
    "overscan": 6
  }
} as const satisfies TableSpec
