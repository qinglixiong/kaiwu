// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * icon 长相「base」：基础图标：四档尺寸走字号令牌，统一线宽。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * icon 长相「base」：基础图标：四档尺寸走字号令牌，统一线宽。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface IconSpec {
  id: string
  description: string
  sizes: Record<'xs' | 'sm' | 'md' | 'lg', string>
  strokeWidth: number
}

export default {
  "id": "icon-base",
  "description": "基础图标：四档尺寸走字号令牌，统一线宽",
  "sizes": {
    "xs": "var(--hs-s-font-label)",
    "sm": "var(--hs-s-font-emphasis)",
    "md": "var(--hs-s-font-title)",
    "lg": "var(--hs-s-font-title)"
  },
  "strokeWidth": 1.75
} as const satisfies IconSpec
