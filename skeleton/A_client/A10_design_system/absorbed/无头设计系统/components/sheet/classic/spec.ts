// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * sheet 长相「classic」：经典侧滑面板：右抽屉整高、底抽限高圆角顶。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * sheet 长相「classic」：经典侧滑面板：右抽屉整高、底抽限高圆角顶。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface SheetSpec {
  id: string
  description: string
  sideWidth: string
  bottomMaxHeight: string
  bg: string
  radius: string
  shadow: string
  padding: string
  backdrop: string
  titleSize: string
}

export default {
  "id": "sheet-classic",
  "description": "经典侧滑面板：右抽屉整高、底抽限高圆角顶",
  "sideWidth": "var(--hs-c-sheet-width)",
  "bottomMaxHeight": "var(--hs-c-sheet-max-height)",
  "bg": "var(--hs-s-color-surface-panel)",
  "radius": "var(--hs-s-radius-panel)",
  "shadow": "var(--hs-s-shadow-3)",
  "padding": "var(--hs-c-sheet-padding)",
  "backdrop": "var(--hs-s-color-bg-mask-soft)",
  "titleSize": "var(--hs-s-font-title)"
} as const satisfies SheetSpec
