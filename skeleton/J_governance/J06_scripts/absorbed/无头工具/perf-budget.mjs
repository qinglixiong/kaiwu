#!/usr/bin/env node
/**
 * 构建性能预算门禁：任何项目构建后都检查首屏入口 JS、CSS 与异步块体积，
 * 防止地基/项目改动悄悄把首屏打胖。默认读取 output/dev，可用参数覆盖目录。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import path from 'node:path'

const outDir = path.resolve(process.argv[2] ?? 'output/dev')
const manifestFile = path.join(outDir, '.vite', 'manifest.json')
if (!existsSync(manifestFile)) {
  console.error(`✗ perf-budget：找不到 ${path.relative(process.cwd(), manifestFile)}，先执行 npm run build`)
  process.exit(1)
}
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
const files = Object.values(manifest).map((item) => item.file).filter(Boolean)
const entryFiles = [...new Set(Object.values(manifest).filter((item) => item.isEntry).map((item) => item.file))]
const assetsDir = path.join(outDir, 'assets')
const cssFiles = existsSync(assetsDir) ? readdirSync(assetsDir).filter((name) => name.endsWith('.css')) : []
// 首屏 CSS = 入口 HTML 直接引用的 stylesheet（懒加载路由/异步块的 CSS 不在首屏预算内；
// 以前把 assets 下所有 CSS 相加，一旦开启按路由拆 CSS 就会把按需样式误算成首屏）。
const htmlEntries = Object.keys(manifest).filter((key) => key.endsWith('.html'))
const entryCssFiles = new Set()
for (const htmlKey of htmlEntries) {
  // manifest 里 index.html 指向入口 JS chunk；HTML 文件本身在 outDir 根下
  const htmlFile = path.join(outDir, htmlKey)
  if (!existsSync(htmlFile)) continue
  const html = readFileSync(htmlFile, 'utf8')
  for (const match of html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*>/g)) {
    const href = match[0].match(/href=["']([^"']+)["']/)?.[1]
    if (href) entryCssFiles.add(path.basename(href))
  }
}
const initialCssFiles = entryCssFiles.size > 0 ? [...entryCssFiles] : cssFiles

const k = (n) => `${(n / 1000).toFixed(2)} kB`
const sizeOf = (file) => {
  const full = path.join(outDir, file)
  if (!existsSync(full)) return null
  const buf = readFileSync(full)
  return { raw: buf.length, gzip: gzipSync(buf, { level: 6 }).length }
}

const budgets = {
  entryRaw: 380_000,
  entryGzip: 130_000,
  // 单文件 CSS 承载设计系统 + 页面样式；gzip 仍以 30KB 硬拦，raw 随组件中心/账户安全页留出余量
  cssRaw: 140_000,
  cssGzip: 30_000,
  chunkRaw: 180_000,
}

let failed = false
const check = (label, actual, limit) => {
  const ok = actual <= limit
  console.log(`${ok ? '✓' : '✗'} ${label}: ${k(actual)}（预算 ≤ ${k(limit)}）`)
  if (!ok) failed = true
}

let totalEntryRaw = 0
let totalEntryGzip = 0
for (const file of entryFiles) {
  const stat = sizeOf(file)
  if (!stat) continue
  totalEntryRaw += stat.raw
  totalEntryGzip += stat.gzip
  console.log(`  entry ${file}: ${k(stat.raw)} / gzip ${k(stat.gzip)}`)
}
check('入口 JS 原始总量', totalEntryRaw, budgets.entryRaw)
check('入口 JS gzip 总量', totalEntryGzip, budgets.entryGzip)

let totalCssRaw = 0
let totalCssGzip = 0
for (const name of initialCssFiles) {
  const stat = sizeOf(path.join('assets', name))
  if (!stat) continue
  totalCssRaw += stat.raw
  totalCssGzip += stat.gzip
}
check('首屏 CSS 原始总量', totalCssRaw, budgets.cssRaw)
check('首屏 CSS gzip 总量', totalCssGzip, budgets.cssGzip)
if (initialCssFiles.length < cssFiles.length) {
  let allRaw = 0
  let allGzip = 0
  for (const name of cssFiles) {
    const stat = sizeOf(path.join('assets', name))
    if (!stat) continue
    allRaw += stat.raw
    allGzip += stat.gzip
  }
  console.log(`  ℹ 全站 CSS（含按需块 ${cssFiles.length} 个）: ${k(allRaw)} / gzip ${k(allGzip)}（不计入首屏预算）`)
}

let largestAsync = { file: '', raw: 0 }
for (const file of files) {
  if (file.endsWith('.css') || entryFiles.includes(file)) continue
  const stat = sizeOf(file)
  if (stat && stat.raw > largestAsync.raw) largestAsync = { file, raw: stat.raw }
}
check(`最大异步块（${largestAsync.file}）`, largestAsync.raw, budgets.chunkRaw)

if (failed) {
  console.error('✗ perf-budget 未通过：首屏资源超过预算，请检查新增依赖/静态 import/未懒加载模块')
  process.exit(1)
}
console.log('✓ perf-budget 通过')
