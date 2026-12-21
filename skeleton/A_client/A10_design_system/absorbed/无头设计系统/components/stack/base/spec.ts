// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * stack 长相「base」：堆叠布局：方向/间距/对齐全走令牌档。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * stack 长相「base」：堆叠布局：方向/间距/对齐全走令牌档。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface StackSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
  directions: readonly ('row' | 'column')[]
}

export default {
  "id": "stack-base",
  "description": "堆叠布局：方向/间距/对齐全走令牌档",
  "parts": [
    "root"
  ],
  "states": [],
  "sizes": {
    "gap1": "var(--hs-s-space-inline)",
    "gap2": "var(--hs-s-space-stack)",
    "gap3": "var(--hs-s-space-field)",
    "gap4": "var(--hs-s-space-card)",
    "gap6": "var(--hs-s-space-section)"
  },
  "directions": [
    "row",
    "column"
  ]
} as const satisfies StackSpec
