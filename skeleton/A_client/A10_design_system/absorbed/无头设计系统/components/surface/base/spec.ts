// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * surface 长相「base」：面容器：flat/raised/outline 三档 elevation。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * surface 长相「base」：面容器：flat/raised/outline 三档 elevation。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface SurfaceSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
  variants: Record<'flat' | 'raised' | 'outline', { background: string; border: string; shadow: string }>
}

export default {
  "id": "surface-base",
  "description": "面容器：flat/raised/outline 三档 elevation",
  "parts": [
    "root"
  ],
  "states": [
    "interactive"
  ],
  "sizes": {
    "radius": "var(--hs-s-radius-panel)",
    "padding": "var(--hs-s-space-card)"
  },
  "variants": {
    "flat": {
      "background": "var(--hs-s-color-surface-panel)",
      "border": "none",
      "shadow": "none"
    },
    "raised": {
      "background": "var(--hs-s-color-surface-raised)",
      "border": "var(--hs-s-border-hairline) solid var(--hs-s-color-border-l2)",
      "shadow": "var(--hs-s-shadow-1)"
    },
    "outline": {
      "background": "transparent",
      "border": "var(--hs-s-border-hairline) solid var(--hs-s-color-border-l2)",
      "shadow": "none"
    }
  }
} as const satisfies SurfaceSpec
