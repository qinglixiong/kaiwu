/** 壳体基线套几何常量：唯一源＝A10 tokens/semantic.json 的 sh 组（本文件为其 mjs 镜像，测试断言一致）。 */

/** 区域词表（原五区壳 rail/topbar/tabstrip/content/bottom＋右栏浮层）。 */
export const REGIONS = Object.freeze(['rail', 'topbar', 'tabstrip', 'content', 'bottom']);

/** 契约几何（px）：行高 30 串顶栏/标签/底栏；左栏 232/收起 0；右栏 overlay；断点 768。 */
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
