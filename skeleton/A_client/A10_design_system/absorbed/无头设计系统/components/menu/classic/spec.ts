// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * menu 长相「classic」：经典菜单：面板浮层、行式项、危险项红字。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * menu 长相「classic」：经典菜单：面板浮层、行式项、危险项红字。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

export interface MenuSpec {
  id: string
  description: string
  content: {
    bg: string
    border: string
    radius: string
    shadow: string
    padding: string
    minWidth: string
  }
  item: {
    height: string
    radius: string
    paddingX: string
    fontSize: string
  }
  dangerColor: string
}

export default {
  "id": "menu-classic",
  "description": "经典菜单：面板浮层、行式项、危险项红字",
  "content": {
    "bg": "var(--hs-s-color-menu-fill)",
    "border": "1px solid var(--hs-s-color-border-l1)",
    "radius": "var(--hs-s-radius-panel)",
    "shadow": "var(--hs-s-shadow-2)",
    "padding": "var(--hs-s-space-inline)",
    "minWidth": "var(--hs-c-menu-min-width)"
  },
  "item": {
    "height": "var(--hs-s-size-control-sm)",
    "radius": "var(--hs-s-radius-control)",
    "paddingX": "var(--hs-s-space-stack)",
    "fontSize": "var(--hs-s-font-body)"
  },
  "dangerColor": "var(--hs-s-color-state-danger)"
} as const satisfies MenuSpec
