// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * toolbar 长相「base」：工具条：横向动作组＋分隔线插口。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * toolbar 长相「base」：工具条：横向动作组＋分隔线插口。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface ToolbarSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
}

export default {
  "id": "toolbar-base",
  "description": "工具条：横向动作组＋分隔线插口",
  "parts": [
    "root",
    "group",
    "separator"
  ],
  "states": [],
  "sizes": {
    "height": "var(--hs-s-size-control-md)",
    "gap": "var(--hs-s-space-stack)",
    "paddingX": "var(--hs-s-space-stack)"
  }
} as const satisfies ToolbarSpec
