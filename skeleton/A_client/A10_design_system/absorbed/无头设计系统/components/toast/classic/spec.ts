// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * toast 长相「classic」：经典轻提示：右上角堆叠、自动消失、类型色标题。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * toast 长相「classic」：经典轻提示：右上角堆叠、自动消失、类型色标题。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface ToastSpec {
  id: string
  description: string
  placement: 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'
  bg: string
  border: string
  radius: string
  shadow: string
  padding: string
  minWidth: string
  titleSize: string
  bodySize: string
}

export default {
  "id": "toast-classic",
  "description": "经典轻提示：右上角堆叠、自动消失、类型色标题",
  "placement": "top-end",
  "bg": "var(--hs-s-color-menu-fill)",
  "border": "1px solid var(--hs-s-color-border-l1)",
  "radius": "var(--hs-s-radius-panel)",
  "shadow": "var(--hs-s-shadow-2)",
  "padding": "var(--hs-s-space-field)",
  "minWidth": "var(--hs-c-toast-min-width)",
  "titleSize": "var(--hs-s-font-body)",
  "bodySize": "var(--hs-s-font-label)"
} as const satisfies ToastSpec
