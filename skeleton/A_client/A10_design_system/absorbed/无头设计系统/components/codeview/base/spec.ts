// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * codeview 长相「base」：代码块：等宽字体令牌＋复制动作插口。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * codeview 长相「base」：代码块：等宽字体令牌＋复制动作插口。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface CodeViewSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
}

export default {
  "id": "codeview-base",
  "description": "代码块：等宽字体令牌＋复制动作插口",
  "parts": [
    "root",
    "pre",
    "code",
    "copy"
  ],
  "states": [
    "copied"
  ],
  "sizes": {
    "radius": "var(--hs-s-radius-panel)",
    "padding": "var(--hs-s-space-field)",
    "font": "var(--hs-s-font-family-code)",
    "fontSize": "var(--hs-s-font-label)"
  }
} as const satisfies CodeViewSpec
