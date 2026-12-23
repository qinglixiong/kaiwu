/** retiehe（热铁盒「积木台」）壳体几何常量：唯一源＝壳自身 src/geometry.mjs。
 *  结构内化自热铁盒工作台：顶栏 + 功能列 + 模块列 + 主内容 + 移动端底部 Tab；
 *  颜色/圆角/排版不归本文件，分别走 A10 语义令牌与 --radius-* 令牌。 */

/** 区域词表（retiehe 六区：顶栏 topbar / 功能列 fn-nav / 模块列 mod-nav / 内容 content / 浮层 overlay / 底部 Tab mobile-tabbar）。 */
export const REGIONS = Object.freeze(['topbar', 'fn-nav', 'mod-nav', 'content', 'overlay', 'mobile-tabbar']);

/** 契约几何（px）：顶栏 38；功能列 152；模块列 152；底部 Tab 54；紧凑断点 650（对齐原版热铁盒工作台实测）。 */
export const GEOMETRY = Object.freeze({
  topbarHeight: 38,
  fnWidth: 152,
  modWidth: 152,
  tabbarHeight: 54,
  compactBreakpoint: 650,
});

/** 壳私有 CSS 变量名 → GEOMETRY 取值路径（段数组，首段为键）；look.css 镜像表据此对账。 */
export const GEOMETRY_VARS = Object.freeze({
  '--rt-topbar-h': ['topbarHeight'],
  '--rt-fn-w': ['fnWidth'],
  '--rt-mod-w': ['modWidth'],
  '--rt-tabbar-h': ['tabbarHeight'],
  '--rt-breakpoint': ['compactBreakpoint'],
});

/** 按 GEOMETRY_VARS 路径取几何值（路径段数组）。 */
export function geometryValue(path) {
  return path.reduce((acc, key) => (acc == null ? acc : acc[key]), GEOMETRY);
}

/** 窄屏判定：视口宽 ≤ 断点即紧凑（移动端底部 Tab 形态）。 */
export function isCompact(viewportWidth, breakpoint = GEOMETRY.compactBreakpoint) {
  return Number.isFinite(viewportWidth) && viewportWidth <= breakpoint;
}

/** 派生态一次求值：docked（宽屏三栏）/ compact（窄屏单栏 + 底部 Tab）。纯函数，不碰 DOM。 */
export function createShellState({ viewportWidth } = {}) {
  const compact = isCompact(viewportWidth);
  return {
    mode: compact ? 'compact' : 'docked',
    regions: [...REGIONS],
    compact,
    topbarHeight: GEOMETRY.topbarHeight,
    fnWidth: GEOMETRY.fnWidth,
    modWidth: GEOMETRY.modWidth,
    tabbarHeight: GEOMETRY.tabbarHeight,
    breakpoint: GEOMETRY.compactBreakpoint,
  };
}
