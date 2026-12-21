#!/usr/bin/env node
/**
 * build-specs.mjs — 让 contract.json 成为组件长相的唯一数据源，spec.ts 改为生成物。
 *
 * 单一真相源（丙·全量生成）：
 *   - 数据（tokens/尺寸/结构）只住 contract.json 的 `spec` 字段；改数据 = 只改这里。
 *   - spec.ts 由本脚本生成：保留原有类型声明（interface/type）与 `satisfies` 校验，
 *     数据字面量从 contract.json.spec 渲染。类型形状原样保留，消费方零改动。
 *   - 首次运行若 contract.json 缺 `spec`，从现有 spec.ts 的默认导出回填一次（迁移）。
 *
 * 用法：node foundation/tools/build-specs.mjs [--check]
 *   --check 只校验生成物是否与契约一致（供 check-docs 门禁调用），不写盘。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '../..')
const specsRoot = path.join(root, 'foundation/kernel/design')
const check = process.argv.includes('--check')

const BANNER =
  '// ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json 生成——改数据请改 contract.json 的 spec 字段，勿手改本文件。\n'

/** 从 openIdx 处的 '{' 找到配对的 '}'，返回闭合括号下标；跳过字符串内的括号。 */
function matchBrace(text, openIdx) {
  let depth = 0
  let quote = null
  for (let i = openIdx; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === '\\') { i++; continue }
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue }
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return i }
  }
  throw new Error('未找到配对括号')
}

/** 解析 spec.ts 的数据声明，返回 { prefix, suffix, exportName, typeName, braceIdx }。 */
function parseDecl(text) {
  // 组件：export default { ... } as const satisfies XSpec
  let m = /export default\s*\{/.exec(text)
  if (m) {
    const braceIdx = text.indexOf('{', m.index)
    const end = matchBrace(text, braceIdx)
    const tail = text.slice(end + 1)
    const sm = /^\s*as const satisfies\s+(\w+)/.exec(tail)
    if (!sm) throw new Error('default 声明缺少 as const satisfies')
    return {
      prefix: text.slice(0, braceIdx),
      suffix: ` as const satisfies ${sm[1]}`,
      exportName: 'default',
      typeName: sm[1],
    }
  }
  // 外壳：export const shellConsoleSpec: ShellSpec = { ... }
  m = /export const\s+(\w+)\s*:\s*(\w+)\s*=\s*\{/.exec(text)
  if (m) {
    const braceIdx = text.indexOf('{', m.index)
    return {
      prefix: text.slice(0, braceIdx),
      suffix: '',
      exportName: m[1],
      typeName: m[2],
    }
  }
  throw new Error('未识别的数据声明')
}

function listSpecFiles(dir) {
  const out = []
  const walk = (current, depth) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const child = path.join(current, entry.name)
      if (fs.existsSync(path.join(child, 'spec.ts'))) out.push(path.join(child, 'spec.ts'))
      if (depth < 4) walk(child, depth + 1)
    }
  }
  walk(dir, 0)
  return out.sort()
}


function flattenSpec(value, prefix = [], out = []) {
  if (Array.isArray(value)) return out
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (['id', 'description', 'parts', 'states', 'directions', 'behavior', 'provenance'].includes(key)) continue
      flattenSpec(child, [...prefix, key], out)
    }
    return out
  }
  if (typeof value === 'string' || typeof value === 'number') out.push([prefix, String(value)])
  return out
}

function kebab(text) {
  return text.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/_/g, '-').replace(/[^a-z0-9-]/g, '')
}

function specCss(comp, variant, spec) {
  // 只投影"真有形"的长相值；纯透传（var(--x) 指向唯一令牌）不重复定义，避免一个含义两个名字。
  const rows = flattenSpec(spec).filter(([, value]) => !/^var\(--hs-[a-z0-9-]+\)$/.test(String(value).trim())).map(([keys, value]) => {
    const name = `--hs-c-${kebab(comp)}-contract-${keys.map(kebab).join('-')}`
    if (/#[0-9a-fA-F]{3,8}|(?:^|\\s)(?:\\d{2,})px\\b/.test(value)) {
      throw new Error(`${comp}/${variant}: 生成长相值含裸色/裸像素 ${name}: ${value}`)
    }
    return `  ${name}: ${value};`
  })
  return `/* ⚙️ 本文件由 foundation/tools/build-specs.mjs 从 contract.json.spec 生成——勿手改。 */\n:root {\n${rows.join('\n')}\n}\n`
}

let stale = []
for (const specFile of listSpecFiles(specsRoot)) {
  const dir = path.dirname(specFile)
  const contractFile = path.join(dir, 'contract.json')
  const raw = fs.readFileSync(specFile, 'utf8')
  // 幂等：历史迁移曾累积多层 banner/描述注释，全部剥净再由本脚本统一拼一次。
  let text = raw
  while (text.startsWith(BANNER)) text = text.slice(BANNER.length)
  // 剥离生成器自己拼的描述注释块（/** ... 长相「...」... */），保留真正的类型声明。
  text = text.replace(/^\/\*\*[\s\S]*?\*\/\s*(?=(export (default|interface|const|type)|\/\*|\/\/|$))/m, '')
  text = text.replace(/^\s*\n/, '')
  const decl = parseDecl(text)

  // 数据源：优先 contract.json.spec；缺失则从现有 spec.ts 回填一次（迁移）。
  let contract = fs.existsSync(contractFile) ? JSON.parse(fs.readFileSync(contractFile, 'utf8')) : {}
  if (contract.spec === undefined) {
    const mod = await import(pathToFileURL(specFile).href)
    const data = decl.exportName === 'default' ? mod.default : mod[decl.exportName]
    if (data === undefined) throw new Error(`${specFile} 取不到导出数据`)
    contract = { ...contract, spec: JSON.parse(JSON.stringify(data)) }
    if (!check) fs.writeFileSync(contractFile, JSON.stringify(contract, null, 2) + '\n')
  }

  const comp = path.basename(path.dirname(dir))
  const variant = path.basename(dir)
  const description = String(contract.spec?.description ?? contract.description ?? '').split('\n')[0].replace(/[。.]$/, '')
  let prefix = decl.prefix
  if (description) {
    const body = prefix.replace(/^\s*\/\*\*[\s\S]*?\*\/\s*/, '')
    prefix = `/**\n * ${comp} 长相「${variant}」：${description}。\n * 行为归引擎/原生语义；本图纸只记部件、状态、尺寸与插口，无框架词。\n */\n\n${body.trimStart()}`
  }
  const generated = BANNER + prefix + JSON.stringify(contract.spec, null, 2) + decl.suffix + '\n'
  if (check) {
    if (generated !== raw) stale.push(path.relative(root, specFile))
  } else {
    fs.writeFileSync(specFile, generated)
  }

  // 组件方案同时生成长相变量投影；primitives/shell 走各自的几何契约，不重复生成。
  if (comp !== 'primitives' && comp !== 'shell') {
    const cssFile = path.join(dir, 'spec.generated.css')
    const css = specCss(comp, variant, contract.spec)
    const current = fs.existsSync(cssFile) ? fs.readFileSync(cssFile, 'utf8') : ''
    if (check) {
      if (css !== current) stale.push(path.relative(root, cssFile))
    } else {
      fs.writeFileSync(cssFile, css)
    }
  }
}

if (check) {
  if (stale.length) {
    console.error('✗ spec.ts 与 contract.json 不同步（请跑 node foundation/tools/build-specs.mjs）：\n  ' + stale.join('\n  '))
    process.exit(1)
  }
  console.log('✓ check-specs: 所有 spec.ts 均由 contract.json 生成且同步')
} else {
  console.log('✓ build-specs: spec.ts 已从 contract.json 生成（数据唯一源 = contract.json.spec）')
}