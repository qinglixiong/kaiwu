// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * input 长相「classic」：经典输入框：凹底填充、细边框、聚焦环、错误红边。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * input 长相「classic」：经典输入框：凹底填充、细边框、聚焦环、错误红边。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface InputSpec {
  id: string
  description: string
  radius: string
  borderWidth: string
  borderColor: string
  bg: string
  focusBorder: string
  invalidBorder: string
  height: Record<'sm' | 'md', string>
  paddingX: string
  fontSize: string
}

export default {
  "id": "input-classic",
  "description": "经典输入框：凹底填充、细边框、聚焦环、错误红边",
  "radius": "var(--hs-c-input-radius)",
  "borderWidth": "var(--hs-s-border-hairline)",
  "borderColor": "var(--hs-s-color-border-l2)",
  "bg": "var(--hs-s-color-input-fill)",
  "focusBorder": "var(--hs-s-color-border-focus)",
  "invalidBorder": "var(--hs-s-color-state-danger)",
  "height": {
    "sm": "var(--hs-c-input-height-sm)",
    "md": "var(--hs-c-input-height-md)"
  },
  "paddingX": "var(--hs-c-input-padding-x-md)",
  "fontSize": "var(--hs-c-input-font-size)"
} as const satisfies InputSpec
