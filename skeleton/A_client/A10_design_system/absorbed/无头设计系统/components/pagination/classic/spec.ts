// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * pagination 长相「classic」：分页：页码项＋省略号＋前后翻页。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * pagination 长相「classic」：分页：页码项＋省略号＋前后翻页。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface PaginationSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
}

export default {
  "id": "pagination-classic",
  "description": "分页：页码项＋省略号＋前后翻页",
  "parts": [
    "root",
    "prev",
    "next",
    "item",
    "ellipsis"
  ],
  "states": [
    "selected",
    "disabled",
    "focus-visible"
  ],
  "sizes": {
    "item": "var(--hs-s-size-control-sm)",
    "gap": "var(--hs-s-space-inline)",
    "radius": "var(--hs-s-radius-control)"
  }
} as const satisfies PaginationSpec
