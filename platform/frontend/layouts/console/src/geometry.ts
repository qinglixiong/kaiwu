/**
 * console 壳几何单一事实源（src/geometry.ts）。
 * 原语义层 sh 组几何项已归壳自持：数值只在本文件维护；look.css 顶部 :root 声明同名 --sh-*
 * 私有变量镜像同值，appearance.json.geometry 同形镜像，tests/contract.test.ts 断言三方一致。
 * 颜色/间距/排版不归本文件：一律走 A10 语义角色。
 */
export const REGIONS = ['rail', 'topbar', 'tabstrip', 'content', 'bottom'] as const;

/**
 * 可选覆盖槽位：不属于五区常驻区域，不占 Grid 列。
 * appearance.json.anatomy 中的 `right-overlay` 即此槽位，不是第六区。
 */
export const OVERLAY_SLOTS = ['right-overlay'] as const;

export const GEOMETRY = Object.freeze({
  rowHeight: 30,
  gutter: 2,
  gap: 2,
  rail: Object.freeze({ defaultWidth: 232, collapsedWidth: 0, minWidth: 120, maxWidth: 320 }),
  centerMin: 400,
  right: Object.freeze({ mode: 'overlay', trackMin: 240, overlayMin: 280, defaultRatio: 0.3, maxRatio: 0.7, edgeGap: 24 }),
  contentInset: 12,
  drawerBreakpoint: 768,
});

/** 壳私有 CSS 变量名 → GEOMETRY 取值路径（段数组，首段为键）；look.css 镜像表据此对账。 */
export const GEOMETRY_VARS = Object.freeze({
  '--sh-row-h': ['rowHeight'],
  '--sh-gutter': ['gutter'],
  '--sh-gap': ['gap'],
  '--sh-rail-w': ['rail', 'defaultWidth'],
  '--sh-rail-min': ['rail', 'minWidth'],
  '--sh-rail-max': ['rail', 'maxWidth'],
  '--sh-center-min': ['centerMin'],
  '--sh-right-track-min': ['right', 'trackMin'],
  '--sh-right-overlay-min': ['right', 'overlayMin'],
  '--sh-edge-gap': ['right', 'edgeGap'],
  '--sh-content-inset': ['contentInset'],
  '--sh-breakpoint': ['drawerBreakpoint'],
});

/** 按 GEOMETRY_VARS 路径取几何值（路径段数组）。 */
export function geometryValue(path: readonly string[]): unknown {
  return path.reduce<unknown>((acc, key) => (acc != null && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : acc), GEOMETRY);
}
