// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * button 长相「classic」：经典按钮：小圆角、发丝边、语义色填充。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * button 长相「classic」：经典按钮：小圆角、发丝边、语义色填充。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface ButtonSpec {
  id: string
  description: string
  radius: string
  border: string
  paddingX: Record<'sm' | 'md' | 'lg', string>
}

export default {
  "id": "button-classic",
  "description": "经典按钮：小圆角、发丝边、语义色填充",
  "radius": "var(--hs-c-button-radius)",
  "border": "var(--hs-s-border-hairline) solid var(--hs-s-color-border-l2)",
  "paddingX": {
    "sm": "var(--hs-c-button-padding-x-sm)",
    "md": "var(--hs-c-button-padding-x-md)",
    "lg": "var(--hs-c-button-padding-x-lg)"
  }
} as const satisfies ButtonSpec
