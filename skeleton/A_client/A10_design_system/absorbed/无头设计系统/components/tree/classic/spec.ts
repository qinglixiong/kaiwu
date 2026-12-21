// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * tree 长相「classic」：树：缩进导引线＋分支展开箭头原地旋转。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * tree 长相「classic」：树：缩进导引线＋分支展开箭头原地旋转。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface TreeSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
}

export default {
  "id": "tree-classic",
  "description": "树：缩进导引线＋分支展开箭头原地旋转",
  "parts": [
    "root",
    "tree",
    "branch",
    "branchControl",
    "branchIndicator",
    "item",
    "itemText",
    "indentGuide"
  ],
  "states": [
    "selected",
    "expanded",
    "disabled",
    "focus-visible"
  ],
  "sizes": {
    "rowHeight": "var(--hs-c-shell-row-height)",
    "indent": "var(--hs-s-space-card)",
    "radius": "var(--hs-s-radius-control)",
    "paddingX": "var(--hs-s-space-stack)"
  }
} as const satisfies TreeSpec
