// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * primitives 长相「base」：行几何 / 按钮 / 面板三份原语契约，只依赖 --hs-* 令牌。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * primitives 长相「base」：行几何 / 按钮 / 面板三份原语契约，只依赖 --hs-* 令牌。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface PrimitivesSpec {
  id: string
  description: string
  /** 文件 → 提供的类名（组件与页面共用，禁止再造私有同名类） */
  files: Record<string, string[]>
  /** 状态前缀：只用 is-*，禁止按钮/行的私有变体类 */
  statePrefix: string
}

export default {
  "id": "primitives-base",
  "description": "行几何 / 按钮 / 面板三份原语契约，只依赖 --hs-* 令牌",
  "files": {
    "row.css": [
      "hs-row"
    ],
    "button.css": [
      "hs-btn"
    ],
    "surface.css": [
      "hs-panel",
      "hs-card",
      "hs-hint",
      "hs-alert"
    ]
  },
  "statePrefix": "is-"
} as const satisfies PrimitivesSpec
