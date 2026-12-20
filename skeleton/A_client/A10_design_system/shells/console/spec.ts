// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
// ⚙️ 本文件由 tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。
export type ShellRegionId = 'rail' | 'topbar' | 'tabstrip' | 'content' | 'bottom'

export type ShellSpec = {
  id: 'shell-console'
  /** 唯一几何：行高 30 串起顶栏/标签/底栏 */
  rowHeight: 30
  gutter: 2
  gap: 2
  /** 左栏：展开=占宽度；收起=0（整条消失，浮层复用同一棵树，不出图标条） */
  rail: { defaultWidth: 232; collapsedWidth: 0; minWidth: 120; maxWidth: 320 }
  centerMin: 400
  right: {
    mode: 'overlay'
    trackMin: 240
    overlayMin: 280
    defaultRatio: 0.3
    maxRatio: 0.7
    /** 浮层距视口右缘留白（width - 24） */
    edgeGap: 24
  }
  /** 右栏浮层与内容区边缘的基础留白 */
  contentInset: 12
  /** 抽屉断点 768（唯一视口换结构的点）；autoCollapse 1024 是左栏偏好不是断点 */
  drawerBreakpoint: 768
  breakpoints: { shell: 768; wide: 900; stack: 720; compact: 620; tight: 440 }
  zIndex: { rail: 20; topbar: 30; drawer: 40; overlay: 50; modal: 60; toast: 70 }
  motion: { fast: 120; normal: 200; slow: 320 }
  regions: readonly ShellRegionId[]
  cssVars: readonly string[]
}

export const shellConsoleSpec: ShellSpec = {
  "id": "shell-console",
  "rowHeight": 30,
  "gutter": 2,
  "gap": 2,
  "rail": {
    "defaultWidth": 232,
    "collapsedWidth": 0,
    "minWidth": 120,
    "maxWidth": 320
  },
  "centerMin": 400,
  "right": {
    "mode": "overlay",
    "trackMin": 240,
    "overlayMin": 280,
    "defaultRatio": 0.3,
    "maxRatio": 0.7,
    "edgeGap": 24
  },
  "contentInset": 12,
  "drawerBreakpoint": 768,
  "breakpoints": {
    "shell": 768,
    "wide": 900,
    "stack": 720,
    "compact": 620,
    "tight": 440
  },
  "zIndex": {
    "rail": 20,
    "topbar": 30,
    "drawer": 40,
    "overlay": 50,
    "modal": 60,
    "toast": 70
  },
  "motion": {
    "fast": 120,
    "normal": 200,
    "slow": 320
  },
  "regions": [
    "rail",
    "topbar",
    "tabstrip",
    "content",
    "bottom"
  ],
  "cssVars": [
    "--hs-c-shell-gutter",
    "--hs-c-shell-gap",
    "--hs-c-shell-row-height",
    "--hs-c-topbar-height",
    "--hs-c-topbar-window-controls",
    "--hs-c-tabbar-height",
    "--hs-c-shell-bottombar-height",
    "--hs-c-rail-width",
    "--hs-c-rail-collapsed-width",
    "--hs-c-shell-frame-rail-width",
    "--hs-c-shell-content-top",
    "--hs-c-shell-content-left",
    "--hs-c-shell-content-right",
    "--hs-c-shell-content-bottom",
    "--hs-s-z-rail",
    "--hs-s-z-topbar",
    "--hs-s-z-drawer",
    "--hs-s-z-overlay",
    "--hs-s-motion-duration-fast",
    "--hs-s-motion-duration-normal",
    "--hs-s-motion-ease-out"
  ]
}
