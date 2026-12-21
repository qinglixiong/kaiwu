// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * checkbox 长相「classic」：经典复选框：方盒圆角、选中品牌色填充、白色对勾。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * checkbox 长相「classic」：经典复选框：方盒圆角、选中品牌色填充、白色对勾。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface CheckboxSpec {
  id: string
  description: string
  box: string
  radius: string
  borderWidth: string
  borderColor: string
  checkedFill: string
  gap: string
  labelSize: string
}

export default {
  "id": "checkbox-classic",
  "description": "经典复选框：方盒圆角、选中品牌色填充、白色对勾",
  "box": "var(--hs-c-checkbox-box)",
  "radius": "var(--hs-c-checkbox-radius)",
  "borderWidth": "var(--hs-s-border-hairline)",
  "borderColor": "var(--hs-s-color-border-l2)",
  "checkedFill": "var(--hs-s-color-brand-fill)",
  "gap": "var(--hs-c-checkbox-gap)",
  "labelSize": "var(--hs-c-checkbox-label-size)"
} as const satisfies CheckboxSpec
