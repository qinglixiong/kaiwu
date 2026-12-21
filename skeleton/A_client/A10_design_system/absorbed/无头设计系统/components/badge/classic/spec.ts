// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * badge 长相「classic」：徽标：五 tone 胶囊，软底深字。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * badge 长相「classic」：徽标：五 tone 胶囊，软底深字。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface BadgeSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  sizes: Record<string, string>
  tones: readonly ('neutral' | 'brand' | 'success' | 'warn' | 'danger')[]
}

export default {
  "id": "badge-classic",
  "description": "徽标：五 tone 胶囊，软底深字",
  "parts": [
    "root"
  ],
  "states": [],
  "sizes": {
    "sm": "var(--hs-s-font-caption)",
    "md": "var(--hs-s-font-label)",
    "radius": "var(--hs-s-radius-pill)",
    "paddingX": "var(--hs-c-badge-padding-x)"
  },
  "tones": [
    "neutral",
    "brand",
    "success",
    "warn",
    "danger"
  ]
} as const satisfies BadgeSpec
