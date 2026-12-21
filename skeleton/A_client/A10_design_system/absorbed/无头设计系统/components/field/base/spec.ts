// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * field 长相「base」：基础表单域：标签在上、控件居中、帮助/错误在下。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * field 长相「base」：基础表单域：标签在上、控件居中、帮助/错误在下。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface FieldSpec {
  id: string
  description: string
  gap: string
  labelSize: string
  helperSize: string
  errorColor: string
  requiredColor: string
}

export default {
  "id": "field-base",
  "description": "基础表单域：标签在上、控件居中、帮助/错误在下",
  "gap": "var(--hs-c-field-gap)",
  "labelSize": "var(--hs-c-field-label-size)",
  "helperSize": "var(--hs-c-field-helper-size)",
  "errorColor": "var(--hs-s-color-state-danger)",
  "requiredColor": "var(--hs-s-color-state-danger)"
} as const satisfies FieldSpec
