// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * select 长相「classic」：经典选择器：输入框式触发器 + 菜单面板浮层。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * select 长相「classic」：经典选择器：输入框式触发器 + 菜单面板浮层。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface SelectSpec {
  id: string
  description: string
  trigger: {
    height: string
    radius: string
    borderWidth: string
    borderColor: string
    bg: string
    paddingX: string
    fontSize: string
  }
  content: {
    bg: string
    border: string
    radius: string
    shadow: string
    padding: string
    maxHeight: string
    itemHeight: string
    itemRadius: string
    itemPaddingX: string
  }
}

export default {
  "id": "select-classic",
  "description": "经典选择器：输入框式触发器 + 菜单面板浮层",
  "trigger": {
    "height": "var(--hs-c-input-height-md)",
    "radius": "var(--hs-c-input-radius)",
    "borderWidth": "var(--hs-s-border-hairline)",
    "borderColor": "var(--hs-s-color-border-l2)",
    "bg": "var(--hs-s-color-input-fill)",
    "paddingX": "var(--hs-c-input-padding-x-md)",
    "fontSize": "var(--hs-c-input-font-size)"
  },
  "content": {
    "bg": "var(--hs-s-color-menu-fill)",
    "border": "var(--hs-s-border-hairline) solid var(--hs-s-color-border-l1)",
    "radius": "var(--hs-s-radius-panel)",
    "shadow": "var(--hs-s-shadow-2)",
    "padding": "var(--hs-c-select-content-padding)",
    "maxHeight": "var(--hs-c-select-max-height)",
    "itemHeight": "var(--hs-c-select-item-height)",
    "itemRadius": "var(--hs-s-radius-control)",
    "itemPaddingX": "var(--hs-c-select-item-padding-x)"
  }
} as const satisfies SelectSpec
