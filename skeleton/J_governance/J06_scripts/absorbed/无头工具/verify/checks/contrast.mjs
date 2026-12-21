/**
 * contrast：语义色对比度（WCAG 2.1 AA）。正文前景对其背景 ≥4.5:1。
 * 门禁五问：①结构事实=tokens/themes 的 alias 色值（file:line）；②事实源=CSS 变量链；
 * ③反向自检=注入不达标色变红；④退役条件=色板改用外部无障碍流程时删本检查；
 * ⑤非名单型=用 WCAG 公式计算，配对表只是"哪些变量该对照"的结构输入。
 */
import { readFileSync } from 'node:fs'

export const id = 'contrast'
export const title = '语义色对比度（WCAG AA）'
export const scopes = ['foundation/kernel/design/tokens', 'foundation/kernel/design/themes']

const FILES = [
  'foundation/kernel/design/tokens/qoder/tokens.css',
  'foundation/kernel/design/themes/qoder/theme.css',
  'foundation/kernel/design/themes/brand/theme.css',
]
// 正文配对：前景变量 → 背景变量列表。disabled 是 WCAG 明确豁免的非活动组件，不检查。
const TEXT_PAIRS = [
  ['--hs-s-color-label-primary', ['--hs-s-color-bg-base', '--hs-s-color-bg-layer-1']],
  ['--hs-s-color-label-secondary', ['--hs-s-color-bg-base', '--hs-s-color-bg-layer-1']],
  ['--hs-s-color-label-tertiary', ['--hs-s-color-bg-base', '--hs-s-color-bg-layer-1']],
  ['--hs-s-color-state-success', ['--hs-s-color-state-success-soft']],
  ['--hs-s-color-state-warning', ['--hs-s-color-state-warning-soft']],
  ['--hs-s-color-state-danger', ['--hs-s-color-state-danger-soft']],
  ['--hs-s-color-state-info', ['--hs-s-color-state-info-soft']],
]
const THRESHOLD = 4.5

function hexToRgb(hex) {
  const h = hex.replace('#', '')
  if (h.length === 3) return [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16))
  if (h.length !== 6) return null
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
function luminance(hex) {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const la = luminance(a); const lb = luminance(b)
  if (la == null || lb == null) return null
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}
function parseDefs(text) {
  const defs = new Map()
  for (const m of text.matchAll(/(--hs-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const value = m[2].trim()
    if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value) || /^var\(--hs-[a-z0-9-]+\)$/.test(value)) {
      defs.set(m[1], value)
    }
  }
  return defs
}
function resolve(defs, name, seen = new Set()) {
  if (seen.has(name)) return null
  const raw = defs.get(name)
  if (!raw) return null
  seen.add(name)
  const m = raw.match(/^var\((--hs-[a-z0-9-]+)\)$/)
  return m ? resolve(defs, m[1], seen) : raw
}
/**
 * 按主题上下文分组：选择器和内容成对，同组（light / dark）按出现顺序合并 defs（后覆盖前），
 * 只检查最终生效值。避免把被覆盖的死定义误报成违规、又漏掉真正生效的值。
 */
function themedDefs(text) {
  const groups = { light: new Map(), dark: new Map() }
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(text))) {
    const selector = m[1]
    const dark = /qoder-dark|prefers-color-scheme:\s*dark/.test(selector)
    const target = dark ? groups.dark : groups.light
    for (const [k, v] of parseDefs(m[2])) target.set(k, v)
  }
  return groups
}

export function run(ctx) {
  for (const file of FILES) {
    if (!ctx.exists(file)) continue
    const defsByTheme = themedDefs(ctx.read(file))
    for (const [theme, defs] of Object.entries(defsByTheme)) {
      for (const [fg, bgs] of TEXT_PAIRS) {
        const fgHex = resolve(defs, fg)
        if (!fgHex) continue
        for (const bg of bgs) {
          const bgHex = resolve(defs, bg)
          if (!bgHex) continue
          const ratio = contrast(fgHex, bgHex)
          if (ratio == null) continue
          if (ratio < THRESHOLD) {
            ctx.add(id, file, null, `[${theme}] ${fg}(${fgHex}) on ${bg}(${bgHex}) = ${ratio.toFixed(2)}:1 < ${THRESHOLD}（WCAG AA 正文）`)
          }
        }
      }
    }
  }
}
