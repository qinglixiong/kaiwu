#!/usr/bin/env node
/**
 * 按模块聚合 node:test 覆盖率（只报告，不改变全局阈值红绿）。
 *
 * 为什么有这个工具：
 *  - `node --test --experimental-test-coverage` 只给"全仓总阈值"和逐文件百分比，
 *    看不到"哪个模块整体偏弱"。本工具在不引入第三方依赖的前提下，解析内置文本
 *    覆盖率报告的目录树，按仓库模块边界（与 verify/policy.mjs 作用域对齐）聚合，
 *    打印模块热点表，供人工定位测试薄弱区。
 *
 * 边界（重要）：
 *  - 全局行/分支/函数阈值仍由子进程的 `--test-coverage-*` 参数强制执行，退出码即门禁结果；
 *    本脚本不另设阈值、不卡门，避免两套口径。
 *  - 文本报告不含语句绝对数，模块均值是"组内文件百分比的算术平均"，仅用于热点排序，
 *    不是语句加权覆盖率；权威数值以子进程 `all files` 行为准。
 *  - 测试文件与 `tests/` 测试支撑目录不计入生产模块热点（它们的覆盖率无生产意义）。
 *  - 解析失败只告警、不影响子进程退出码（报告格式属实验性，本工具是观测附加项）。
 *
 * 用法：`npm run test:coverage`（release 门也走这里）。
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const loader = path.join(root, 'foundation/tools/node-alias.mjs')

function main() {
  // 与 package.json 原 test:coverage 完全一致的阈值参数：门禁口径不变。
  const child = spawnSync(
    process.execPath,
    [
      '--import', loader,
      '--test',
      '--experimental-test-coverage',
      '--test-coverage-lines=85',
      '--test-coverage-branches=70',
      '--test-coverage-functions=80',
    ],
    { cwd: root, encoding: 'utf8' },
  )

  // 原样透传子进程输出（含内置覆盖率报告），再附加模块表。
  if (child.stdout) process.stdout.write(child.stdout)
  if (child.stderr) process.stderr.write(child.stderr)

  const report = `${child.stdout ?? ''}\n${child.stderr ?? ''}`
  try {
    const modules = parseCoverageReport(report)
    printModuleTable(modules)
  } catch (err) {
    process.stderr.write(`\n[coverage-modules] 模块聚合解析失败（不影响覆盖率门禁）：${err?.message ?? err}\n`)
  }

  process.exit(child.status ?? 1)
}

/** 解析 `# start of coverage report` 与 `# end of coverage report` 之间的目录树。 */
export function parseCoverageReport(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.includes('start of coverage report'))
  const end = lines.findIndex((l) => l.includes('end of coverage report'))
  const body = start >= 0 && end > start ? lines.slice(start + 1, end) : lines

  /** @type {{depth:number,name:string}[]} 目录栈，按树深度维护 */
  const stack = []
  /** @type {{file:string,line:number,branch:number,funcs:number}[]} */
  const leaves = []

  for (const raw of body) {
    if (!raw.includes('|')) continue
    const line = raw.replace(/^#/, '')
    const lead = line.match(/^ */)?.[0].length ?? 0
    const depth = lead - 1 // `# foundation` 前导 1 空格 = 深度 0
    const cells = line.split('|').map((c) => c.trim())
    const name = cells[0]
    if (!name || name === 'file' || name === 'all files') continue

    const linePct = cells[1] ?? ''
    const isLeaf = /^\d+(\.\d+)?$/.test(linePct)
    if (!isLeaf) {
      // 目录行：压栈并截断到当前深度。
      stack[depth] = { depth, name }
      stack.length = depth + 1
      continue
    }

    const dirs = stack.slice(0, depth).map((d) => d.name)
    const rel = [...dirs, name].join('/')
    // 测试自身与 tests/ 支撑目录不进生产模块热点。
    if (/(^|\/)tests\//.test(rel) || /\.(test|spec)\.[jt]s$/.test(name)) continue
    leaves.push({
      file: rel,
      line: Number.parseFloat(cells[1]),
      branch: Number.parseFloat(cells[2] ?? '0'),
      funcs: Number.parseFloat(cells[3] ?? '0'),
    })
  }
  return aggregate(leaves)
}

/** 按仓库模块边界归组（与 foundation/tools/verify/policy.mjs 的作用域方向对齐）。 */
export function moduleOf(p) {
  if (!p.includes('/')) return 'root-config'
  if (p.startsWith('foundation/kernel/domain/')) return 'kernel/domain'
  if (p.startsWith('foundation/kernel/compose/')) return 'kernel/compose'
  if (p.startsWith('foundation/kernel/ports/')) return 'kernel/ports'
  if (p.startsWith('foundation/kernel/defaults/')) return 'kernel/defaults'
  if (p.startsWith('foundation/kernel/')) return 'kernel/other'
  if (p.startsWith('foundation/deploys/')) return 'foundation/deploys'
  const be = p.match(/^foundation\/backends\/([^/]+)\//)
  if (be) return `backends/${be[1]}`
  if (p.startsWith('foundation/backends/')) return 'backends'
  if (p.startsWith('foundation/frontends/')) return 'frontends'
  if (p.startsWith('foundation/tools/')) return 'foundation/tools'
  if (p.startsWith('foundation/tests/')) return 'foundation/tests'
  if (p.startsWith('foundation/')) return 'foundation/other'
  if (p.startsWith('projects/cockpit/shared/app/')) return 'cockpit/app'
  if (p.startsWith('projects/cockpit/shared/domain/')) return 'cockpit/domain'
  if (p.startsWith('projects/cockpit/shared/data/')) return 'cockpit/data'
  if (p.startsWith('projects/cockpit/shared/ui/')) return 'cockpit/ui'
  if (p.startsWith('projects/cockpit/modules/')) return 'cockpit/modules'
  if (p.startsWith('projects/cockpit/')) return 'cockpit/other'
  const pm = p.match(/^projects\/([^/]+)\//)
  if (pm) return `projects/${pm[1]}`
  return 'other'
}

function aggregate(leaves) {
  const groups = new Map()
  for (const leaf of leaves) {
    const mod = moduleOf(leaf.file)
    if (!groups.has(mod)) groups.set(mod, [])
    groups.get(mod).push(leaf)
  }
  const rows = []
  for (const [mod, files] of groups) {
    const avg = (key) => files.reduce((s, f) => s + f[key], 0) / files.length
    const weakest = [...files].sort((a, b) => a.line - b.line)[0]
    rows.push({
      mod,
      count: files.length,
      line: avg('line'),
      branch: avg('branch'),
      funcs: avg('funcs'),
      weakest: weakest ? `${weakest.file}(${weakest.line.toFixed(1)}%)` : '-',
    })
  }
  // 行覆盖率最低的模块排最前，便于先看热点。
  return rows.sort((a, b) => a.line - b.line)
}

function printModuleTable(rows) {
  if (!rows.length) return
  const pad = (s, n) => String(s).padEnd(n)
  process.stdout.write('\n# ===== 模块覆盖率热点（文件均值，仅观测；门禁以 all files 阈值为准）=====\n')
  process.stdout.write(
    `# ${pad('模块', 22)}${pad('文件数', 6)}${pad('行%', 8)}${pad('分支%', 8)}${pad('函数%', 8)}最弱文件\n`,
  )
  for (const r of rows) {
    process.stdout.write(
      `# ${pad(r.mod, 22)}${pad(String(r.count), 6)}${pad(r.line.toFixed(1), 8)}${pad(r.branch.toFixed(1), 8)}${pad(r.funcs.toFixed(1), 8)}${r.weakest}\n`,
    )
  }
  process.stdout.write('# ============================================================================\n')
}

// 仅在直接执行时跑测试；被 import 时只导出解析函数（便于单测）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
