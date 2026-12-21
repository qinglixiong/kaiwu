// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * dialog 长相「classic」：经典弹窗：居中面板、软遮罩、三档宽度。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * dialog 长相「classic」：经典弹窗：居中面板、软遮罩、三档宽度。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface DialogSpec {
  id: string
  description: string
  width: Record<'sm' | 'md' | 'lg', string>
  bg: string
  radius: string
  shadow: string
  padding: string
  backdrop: string
  titleSize: string
  bodySize: string
}

export default {
  "id": "dialog-classic",
  "description": "经典弹窗：居中面板、软遮罩、三档宽度",
  "width": {
    "sm": "var(--hs-c-dialog-max-w-sm)",
    "md": "var(--hs-c-dialog-max-w-md)",
    "lg": "var(--hs-c-dialog-max-w-lg)"
  },
  "bg": "var(--hs-s-color-surface-panel)",
  "radius": "var(--hs-s-radius-panel)",
  "shadow": "var(--hs-s-shadow-3)",
  "padding": "var(--hs-c-dialog-padding)",
  "backdrop": "var(--hs-s-color-bg-mask-soft)",
  "titleSize": "var(--hs-s-font-title)",
  "bodySize": "var(--hs-s-font-body)"
} as const satisfies DialogSpec
