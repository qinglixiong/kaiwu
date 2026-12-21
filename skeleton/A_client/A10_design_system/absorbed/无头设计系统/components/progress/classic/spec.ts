// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * progress 长相「classic」：经典进度条：轨道 + 填充，支持确定值与不确定态，用于异步任务进度。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface ProgressSpec {
  id: string
  description: string
  trackBg: string
  rangeBg: string
  height: string
  radius: string
  labelSize: string
  labelColor: string
}
export default {
  "id": "progress-classic",
  "description": "经典进度条：轨道 + 填充，支持确定值与不确定态，用于异步任务进度",
  "trackBg": "var(--hs-s-color-bg-sunken)",
  "rangeBg": "var(--hs-s-color-brand-fill)",
  "height": "var(--hs-s-space-half)",
  "radius": "var(--hs-s-radius-pill)",
  "labelSize": "var(--hs-s-font-label)",
  "labelColor": "var(--hs-s-color-label-secondary)"
} as const satisfies ProgressSpec
