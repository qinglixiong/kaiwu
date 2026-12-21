// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * tabs 长相「classic」：内容标签页：下划线选中态，列表横滑。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * tabs 长相「classic」：内容标签页：下划线选中态，列表横滑。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface TabsSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
}

export default {
  "id": "tabs-classic",
  "description": "内容标签页：下划线选中态，列表横滑",
  "parts": [
    "root",
    "list",
    "trigger",
    "content",
    "indicator"
  ],
  "states": [
    "selected",
    "disabled",
    "focus-visible"
  ],
  "sizes": {
    "height": "var(--hs-s-size-control-md)",
    "gap": "var(--hs-s-space-stack)",
    "radius": "var(--hs-s-radius-control)",
    "paddingX": "var(--hs-s-space-field)"
  }
} as const satisfies TabsSpec
