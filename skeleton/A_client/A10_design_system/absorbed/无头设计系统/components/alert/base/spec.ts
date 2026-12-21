// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * alert 长相「base」：内联语义提示条：info/success/warning/danger 四语气，复用原语长相，role 随语气。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface AlertSpec {
  id: string
  description: string
  parts: readonly string[]
  states: readonly string[]
  gap: string
  titleSize: string
}
export default {
  "id": "alert-base",
  "description": "内联语义提示条：info/success/warning/danger 四语气，复用原语长相，role 随语气",
  "parts": [
    "root",
    "icon",
    "title",
    "desc"
  ],
  "states": [],
  "gap": "var(--hs-s-space-stack)",
  "titleSize": "var(--hs-s-font-emphasis)"
} as const satisfies AlertSpec
