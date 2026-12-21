// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * empty 长相「base」：空态：图标＋标题＋描述＋动作插口。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * empty 长相「base」：空态：图标＋标题＋描述＋动作插口。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface EmptySpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
}

export default {
  "id": "empty-base",
  "description": "空态：图标＋标题＋描述＋动作插口",
  "parts": [
    "root",
    "icon",
    "title",
    "desc",
    "action"
  ],
  "states": [],
  "sizes": {
    "icon": "var(--hs-s-font-title)",
    "gap": "var(--hs-s-space-stack)",
    "padding": "var(--hs-s-space-section)"
  }
} as const satisfies EmptySpec
