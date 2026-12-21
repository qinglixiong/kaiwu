// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * skeleton 长相「base」：加载占位：文本行/圆形/矩形三种形状，带 shimmer 微光。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface SkeletonSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  bg: string
  highlight: string
  radius: string
  lineHeight: string
  circleRadius: string
}
export default {
  "id": "skeleton-base",
  "description": "加载占位：文本行/圆形/矩形三种形状，带 shimmer 微光",
  "parts": [
    "root"
  ],
  "states": [],
  "bg": "var(--hs-s-color-bg-sunken)",
  "highlight": "var(--hs-s-color-bg-hover)",
  "radius": "var(--hs-s-radius-control)",
  "lineHeight": "var(--hs-s-space-field)",
  "circleRadius": "var(--hs-s-radius-pill)"
} as const satisfies SkeletonSpec
