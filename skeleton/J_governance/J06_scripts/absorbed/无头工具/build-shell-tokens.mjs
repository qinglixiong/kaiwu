#!/usr/bin/env node
/**
 * build-shell-tokens.mjs — 外壳几何投影。
 * 唯一真相源：foundation/kernel/design/shell/console/contract.json 的 geometry/zIndex/contentToolbar/viewToggle/floating。
 * 生成物：foundation/kernel/design/tokens/qoder/shell-geometry.generated.css（勿手改）。
 *
 * 用法：node foundation/tools/build-shell-tokens.mjs [--check]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const contractPath = path.join(root, 'foundation/kernel/design/shell/console/contract.json')
const outPath = path.join(root, 'foundation/kernel/design/tokens/qoder/shell-geometry.generated.css')
const check = process.argv.includes('--check')

const c = JSON.parse(fs.readFileSync(contractPath, 'utf8'))
const g = c.geometry
const px = (n) => `${n}px`

const vars = [
  ['--hs-c-shell-gutter', px(g.gutter)],
  ['--hs-c-shell-gap', px(g.gap)],
  ['--hs-c-shell-gap-y', px(g.gap)],
  ['--hs-c-shell-row-height', px(g.rowHeight)],
  ['--hs-c-shell-row-padding-y', px(g.rowPadY)],
  ['--hs-c-shell-row-padding-x', px(g.rowPadX)],
  ['--hs-s-space-row-gap', px(g.rowGap)],
  ['--hs-c-topbar-height', 'var(--hs-c-shell-row-height)'],
  ['--hs-c-topbar-window-controls', px(g.topbar.windowControlsWidth)],
  ['--hs-c-tabbar-height', 'var(--hs-c-shell-row-height)'],
  ['--hs-c-shell-bottombar-height', g.bottomHeight.default],
  ['--hs-c-rail-width', px(g.rail.defaultWidth)],
  ['--hs-c-rail-collapsed-width', px(g.rail.collapsedWidth)],
  ['--hs-c-rail-flyout-width', px(g.rail.flyout.width)],
  ['--hs-c-rail-flyout-inset', px(g.rail.flyout.inset)],
  ['--hs-c-rail-flyout-padding', px(g.rail.flyout.padding)],
  ['--hs-c-rail-motion', `${g.rail.motion.expand}ms`],
  ['--hs-c-rail-ease', g.rail.motion.ease],
  ['--hs-c-rail-flyout-motion', `${g.rail.motion.flyout}ms`],
  ['--hs-c-rail-flyout-enter-delay', `${g.rail.motion.flyoutContentDelay}ms`],
  ['--hs-c-rail-flyout-exit', `${g.rail.motion.flyoutContentExit}ms`],
  ['--hs-c-rail-min', px(g.rail.minWidth)],
  ['--hs-c-nav-inset', px(g.nav.inset)],
  ['--hs-c-nav-indent', px(g.nav.indent)],
  ['--hs-c-nav-icon', px(g.nav.icon)],
  ['--hs-c-nav-gap', px(g.nav.gap)],
  ['--hs-c-nav-chevron', px(g.nav.chevron)],
  ['--hs-c-nav-section-height', px(g.nav.sectionLabelHeight)],
  ['--hs-c-rail-max', px(g.rail.maxWidth)],
  ['--hs-c-page-padding', px(g.pagePadding)],
  ['--hs-c-shell-edge-inset', px(g.edgeInset)],
  ['--hs-c-shell-content-inset', px(g.contentInset)],
  ['--hs-c-shell-content-top-offset', px(g.contentTopOffset)],
  ['--hs-c-shell-right-overlay-min', px(g.right.overlayMin)],
  ['--hs-c-shell-right-edge-gap', px(g.right.edgeGap)],
  ['--hs-c-shell-floating-gap', px(c.floating.gap)],
  ['--hs-c-shell-floating-min-height', px(c.floating.minHeight)],
  ['--hs-c-shell-floating-max-height', px(c.floating.maxHeight)],
  ['--hs-c-toolbar-height', px(c.contentToolbar.height)],
  ['--hs-c-toolbar-inset', px(c.contentToolbar.inset)],
  ['--hs-c-shell-view-toggle-height', px(c.viewToggle.height)],
  ['--hs-c-shell-view-toggle-item-height', px(c.viewToggle.itemHeight)],
  ['--hs-c-shell-resizer-hit', px(g.right.resizer.hitWidth)],
  ['--hs-c-shell-resizer-line', px(g.right.resizer.lineWidth)],
  ['--hs-c-tabs-close-size', px(g.tab.closeButton)],
  ['--hs-c-sheet-max-height', px(g.right.bottomSheet.max)],
  ['--hs-s-z-rail', String(c.zIndex.rail)],
  ['--hs-s-z-topbar', String(c.zIndex.topbar)],
  ['--hs-s-z-drawer', String(c.zIndex.drawer)],
  ['--hs-s-z-overlay', String(c.zIndex.overlay)],
  ['--hs-s-z-modal', String(c.zIndex.modal)],
  ['--hs-s-z-toast', String(c.zIndex.toast)],
]

const body = [
  '/* ⚙️ 由 foundation/tools/build-shell-tokens.mjs 从 shell/console/contract.json 生成——勿手改。 */',
  '/* 外壳几何唯一真相源 = contract.json；tokens.css 不再手写这些值。 */',
  '',
  ':root {',
  ...vars.map(([name, value]) => `  ${name}: ${value};`),
  '}',
  '',
].join('\n')

if (check) {
  const current = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : ''
  if (current !== body) {
    console.error('✗ shell 几何投影过期：运行 node foundation/tools/build-shell-tokens.mjs')
    process.exit(1)
  }
  console.log('✓ shell 几何投影与 contract 同步')
} else {
  fs.writeFileSync(outPath, body)
  console.log(`✓ build-shell-tokens: 已生成 ${path.relative(root, outPath)}`)
}
