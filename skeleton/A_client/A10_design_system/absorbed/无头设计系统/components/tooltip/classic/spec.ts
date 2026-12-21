// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * tooltip 长相「classic」：经典文字提示：悬停/聚焦显示的小气泡，用于图标按钮与缩略文案。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface TooltipSpec {
  id: string
  description: string
  bg: string
  color: string
  radius: string
  padding: string
  fontSize: string
  maxWidth: string
}
export default {
  "id": "tooltip-classic",
  "description": "经典文字提示：悬停/聚焦显示的小气泡，用于图标按钮与缩略文案",
  "bg": "var(--hs-s-color-bg-inverse)",
  "color": "var(--hs-s-color-label-inverse)",
  "radius": "var(--hs-s-radius-small)",
  "padding": "var(--hs-s-space-inline)",
  "fontSize": "var(--hs-s-font-caption)",
  "maxWidth": "var(--hs-s-space-page)"
} as const satisfies TooltipSpec
