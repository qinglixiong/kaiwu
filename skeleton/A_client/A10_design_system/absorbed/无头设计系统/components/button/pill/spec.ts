// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * button 长相「pill」：药丸按钮：全圆角、无边框、软底。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
/**
 * button 长相「pill」：药丸按钮：全圆角、无边框、软底。
 * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。
 */

import type { ButtonSpec } from '../classic/spec.ts'

export default {
  "id": "button-pill",
  "description": "药丸按钮：全圆角、无边框、软底",
  "radius": "var(--hs-s-radius-pill)",
  "border": "none",
  "paddingX": {
    "sm": "var(--hs-c-button-padding-x-md)",
    "md": "var(--hs-c-button-padding-x-lg)",
    "lg": "var(--hs-c-button-padding-x-lg)"
  }
} as const satisfies ButtonSpec
