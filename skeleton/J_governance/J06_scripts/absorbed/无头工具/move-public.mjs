#!/usr/bin/env node
/**
 * move-public.mjs — 一次挪完地基公开文件。
 *
 * 用法：node foundation/tools/move-public.mjs <逻辑名> <新物理路径> [--write]
 * 例：  node foundation/tools/move-public.mjs @kernel/domain/format.ts foundation/kernel/model/format.ts --write
 *
 * 默认 dry-run：只打印将发生的改动，不落盘。--write 才执行。
 *
 * 一次做完的四件事：
 *   1. 物理挪动文件（git mv 保留历史，非 git 库回退 rename）；
 *   2. 重写仓库内所有指向旧路径的相对引用（含地基内部、测试、生成物的源码引用）；
 *   3. 更新 foundation/contract.json 的 publicSurface[逻辑名] 的值；
 *   4. 更新 tsconfig.json 的 paths[逻辑名]（Vite / Node loader 从契约动态派生，无需改）。
 *
 * 项目源码用逻辑名，全程不动——这正是 publicSurface 的意义。
 * 新路径必须仍在该逻辑名所属的粗别名根下，否则逻辑名的命名空间就自相矛盾。
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const argv = process.argv.slice(2)
const write = argv.includes('--write')
const args = argv.filter((item) => item !== '--write')

if (args.length !== 2) {
  console.error('用法：node foundation/tools/move-public.mjs <逻辑名> <新物理路径> [--write]')
  process.exit(1)
}

const [name, rawNew] = args
const newPath = rawNew.split(path.sep).join('/').replace(/^\.\//, '').replace(/\/+$/, '')
const CONTRACT = 'foundation/contract.json'
const TSCONFIG = 'tsconfig.json'
const contract = JSON.parse(fs.readFileSync(path.join(root, CONTRACT), 'utf8'))
const oldPath = contract.publicSurface?.[name]

if (!oldPath) {
  console.error(`✗ 逻辑名 ${name} 未在 publicSurface 登记（先从项目实际引用登记，不要凭空挪）`)
  process.exit(1)
}
if (!fs.existsSync(path.join(root, oldPath))) {
  console.error(`✗ 旧文件不存在：${oldPath}`)
  process.exit(1)
}
if (fs.existsSync(path.join(root, newPath))) {
  console.error(`✗ 新路径已被占用：${newPath}`)
  process.exit(1)
}
if (newPath === oldPath) {
  console.error('✗ 新旧路径相同，无需挪动')
  process.exit(1)
}

// 逻辑名必须留在原来的粗别名命名空间下：@kernel/... 只能挪到 foundation/kernel/... 里。
const alias = Object.keys(contract.surface ?? {}).find((prefix) => name.startsWith(`${prefix}/`))
if (!alias) {
  console.error(`✗ 逻辑名 ${name} 不属于任何 surface 别名`)
  process.exit(1)
}
const aliasRoot = String(contract.surface[alias]).replace(/\/+$/, '')
if (!newPath.startsWith(`${aliasRoot}/`)) {
  console.error(`✗ 新路径 ${newPath} 越出别名根 ${aliasRoot}/（逻辑名会失去归属）`)
  process.exit(1)
}

// 扫描源码里的相对引用。用正则而不是 AST：除了 import/export，还要覆盖
// new URL('./x.ts', import.meta.url) 这类字符串引用，AST 只抓 import 会漏。
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'output', '.workbuddy', '.local'].includes(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

// .md 也要扫：操作指南里会贴 import 示例，挪完不改就死链。
// 但 AGENTS/黑板 与 .workbuddy/memory 是历史档案，记录当时的事实，改写等于篡改历史。
const SKIP_DOC_PREFIXES = ['AGENTS/黑板/', '.workbuddy/memory/']
const SOURCE_RE = /\.(ts|tsx|mjs|js|css|json|md)$/i
const STRIP_EXT = /\.(ts|tsx|mjs|js)$/
const files = walk(root).filter((file) => SOURCE_RE.test(file))
const planned = new Map()
const changes = []

for (const file of files) {
  const rel = path.relative(root, file).split(path.sep).join('/')
  if (rel === CONTRACT || rel === TSCONFIG) continue // 这两处由下面单独处理
  if (SKIP_DOC_PREFIXES.some((prefix) => rel.startsWith(prefix))) continue // 历史档案不改
  const text = fs.readFileSync(file, 'utf8')
  let next = text

  // A. 相对引用：引号配对 + 按所在文件解析。覆盖 import / export / new URL / CSS url()。
  next = next.replace(/(['"])(\.[^'"\n]+)\1/g, (full, quote, spec) => {
    const resolved = path.relative(root, path.resolve(path.dirname(file), spec)).split(path.sep).join('/')
    const isExact = resolved === oldPath
    const isExtensionless = resolved.replace(STRIP_EXT, '') === oldPath.replace(STRIP_EXT, '')
    if (!isExact && !isExtensionless) return full
    let target = path.relative(path.dirname(file), path.join(root, newPath)).split(path.sep).join('/')
    if (!target.startsWith('.')) target = `./${target}`
    if (!STRIP_EXT.test(spec)) target = target.replace(STRIP_EXT, '')
    changes.push({ file: rel, from: spec, to: target, kind: '相对引用' })
    return `${quote}${target}${quote}`
  })

  // B. 根路径字面量：生成器把仓库根相对路径写进模板字符串（${up}/foundation/... 这种，
  //    引号被 ${} 打断，配对正则抓不到）。不限引号，直接替换明确的路径片段。
  //    只替换整段路径（前后是引号、斜杠或空白），避免误伤注释里的一句描述。
  const bare = oldPath.replace(/^\//, '')
  const bareEscaped = bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const literalRe = new RegExp(`(['"\`\\s/])${bareEscaped}(?=['"\`\\s/])`, 'g')
  next = next.replace(literalRe, (full, lead) => {
    changes.push({ file: rel, from: bare, to: newPath, kind: '根路径字面量' })
    return `${lead}${newPath}`
  })

  if (next !== text) planned.set(file, next)
}

// C. 被挪文件自身的相对引用：挪走后它和原来的邻居不再同目录，
//    './nav.ts' 这类必须按新位置重算。漏掉会让门禁全绿但 tsc 报一堆找不到模块。
{
  const file = path.join(root, oldPath)
  const rel = oldPath
  const text = fs.readFileSync(file, 'utf8')
  const next = text.replace(/(['"])(\.[^'"\n]+)\1/g, (full, quote, spec) => {
    const resolvedAbs = path.resolve(path.dirname(file), spec)
    const resolved = path.relative(root, resolvedAbs).split(path.sep).join('/')
    const stripped = resolved.replace(STRIP_EXT, '')
    const oldDir = path.dirname(oldPath)
    // 只重算指向"随文件一起搬走区域之外"的邻居；指向自身的引用在 A 步已处理。
    if (!stripped.startsWith(`${oldDir}/`)) return full
    const target = path.relative(path.dirname(path.join(root, newPath)), resolvedAbs).split(path.sep).join('/')
    const withDot = target.startsWith('.') ? target : `./${target}`
    const final = STRIP_EXT.test(spec) ? withDot : withDot.replace(STRIP_EXT, '')
    changes.push({ file: rel, from: spec, to: final, kind: '被挪文件内部引用' })
    return `${quote}${final}${quote}`
  })
  if (next !== text) planned.set(file, next)
}

const nextContract = JSON.parse(JSON.stringify(contract))
nextContract.publicSurface[name] = newPath
const nextTsconfig = JSON.parse(fs.readFileSync(path.join(root, TSCONFIG), 'utf8'))
nextTsconfig.compilerOptions ??= {}
nextTsconfig.compilerOptions.paths ??= {}
nextTsconfig.compilerOptions.paths[name] = [newPath]
planned.set(path.join(root, CONTRACT), `${JSON.stringify(nextContract, null, 2)}\n`)
planned.set(path.join(root, TSCONFIG), `${JSON.stringify(nextTsconfig, null, 2)}\n`)

console.log(`${write ? '执行' : '预演'}：${name}`)
console.log(`  ${oldPath} → ${newPath}`)
const rootLiteralCount = changes.filter((item) => item.kind === '根路径字面量').length
console.log(`  引用 ${changes.length} 处（${new Set(changes.map((item) => item.file)).size} 个文件；其中根路径字面量 ${rootLiteralCount} 处）：`)
for (const item of changes.slice(0, 30)) console.log(`    [${item.kind}] ${item.file}: ${item.from} → ${item.to}`)
if (changes.length > 30) console.log(`    ... 另有 ${changes.length - 30} 处`)
console.log(`  契约 publicSurface[${name}] → ${newPath}`)
console.log(`  tsconfig.paths[${name}] → [${newPath}]`)

if (!write) {
  console.log('\n这是预演。确认后加 --write 落盘。')
  process.exit(0)
}

for (const [file, text] of planned) fs.writeFileSync(file, text)

// git mv 保留历史；非 git 库或文件未被跟踪时回退到普通 rename。
const targetDir = path.dirname(path.join(root, newPath))
fs.mkdirSync(targetDir, { recursive: true })
try {
  execFileSync('git', ['mv', oldPath, newPath], { cwd: root, stdio: 'pipe' })
} catch {
  fs.renameSync(path.join(root, oldPath), path.join(root, newPath))
}

console.log(`\n✓ 已挪动并改完引用。下一步：npm run gen && npm run check`)
