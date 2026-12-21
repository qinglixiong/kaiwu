// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * switch 长相「classic」：经典开关：药丸轨道、圆滑块、选中语义色填充。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * switch 长相「classic」：经典开关：药丸轨道、圆滑块、选中语义色填充。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface SwitchSpec {
  id: string
  description: string
  radius: string
  borderWidth: string
  /** 未选中态边框色（选中态边框色随轨道填充，见绑定状态映射） */
  borderColor: string
  /** 轨道宽高（按尺寸档） */
  track: Record<'sm' | 'md', { width: string; height: string }>
  /** 滑块边长（按尺寸档） */
  thumb: Record<'sm' | 'md', string>
  /** 滑块与轨道的内边距 */
  inset: string
}

export default {
  "id": "switch-classic",
  "description": "经典开关：药丸轨道、圆滑块、选中语义色填充",
  "radius": "var(--hs-s-radius-pill)",
  "borderWidth": "var(--hs-s-border-hairline)",
  "borderColor": "var(--hs-s-color-border-l2)",
  "track": {
    "sm": {
      "width": "var(--hs-c-switch-track-w-sm)",
      "height": "var(--hs-c-switch-track-h-sm)"
    },
    "md": {
      "width": "var(--hs-c-switch-track-w-md)",
      "height": "var(--hs-c-switch-track-h-md)"
    }
  },
  "thumb": {
    "sm": "var(--hs-c-switch-thumb-sm)",
    "md": "var(--hs-c-switch-thumb-md)"
  },
  "inset": "var(--hs-c-switch-inset)"
} as const satisfies SwitchSpec
