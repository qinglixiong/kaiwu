// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * popover 长相「classic」：经典弹出面板：触发按钮 + 定位浮层 + 箭头，用于筛选/设置等非模态补充信息。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface PopoverSpec {
  id: string
  description: string
  bg: string
  radius: string
  shadow: string
  padding: string
  maxWidth: string
  border: string
  titleSize: string
  bodySize: string
}
export default {
  "id": "popover-classic",
  "description": "经典弹出面板：触发按钮 + 定位浮层 + 箭头，用于筛选/设置等非模态补充信息",
  "bg": "var(--hs-s-color-surface-popover)",
  "radius": "var(--hs-s-radius-card)",
  "shadow": "var(--hs-s-shadow-2)",
  "padding": "var(--hs-s-space-card)",
  "maxWidth": "var(--hs-s-space-page-wide)",
  "border": "var(--hs-s-border-hairline)",
  "titleSize": "var(--hs-s-font-emphasis)",
  "bodySize": "var(--hs-s-font-label)"
} as const satisfies PopoverSpec
