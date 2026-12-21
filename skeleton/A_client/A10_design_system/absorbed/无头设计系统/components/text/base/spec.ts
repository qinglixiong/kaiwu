// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * text 长相「base」：基础文本：正文/说明/数字/代码四档。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * text 长相「base」：基础文本：正文/说明/数字/代码四档。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface TextSpec {
  id: string
  description: string
  variants: Record<'body' | 'caption' | 'numeric' | 'code', {
    fontSize: string
    mono?: boolean
    tabular?: boolean
  }>
}

export default {
  "id": "text-base",
  "description": "基础文本：正文/说明/数字/代码四档",
  "variants": {
    "body": {
      "fontSize": "var(--hs-s-font-body)"
    },
    "caption": {
      "fontSize": "var(--hs-s-font-caption)"
    },
    "numeric": {
      "fontSize": "var(--hs-s-font-body)",
      "tabular": true
    },
    "code": {
      "fontSize": "var(--hs-s-font-label)",
      "mono": true
    }
  }
} as const satisfies TextSpec
