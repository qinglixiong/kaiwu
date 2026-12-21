/**
 * generated：生成投影同步、仓库卫生、固定读预算、技能路由、文档验真。
 * 文档验真为阻塞级：文档提到的路径、命令、链接、文件名都必须真实存在。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  AXES,
  DOC_PATH_PREFIXES,
  DOC_PATH_SUFFIX_RE,
  DOC_TRUTH_SKIP_DIRS,
  FIXED_READ_CAPS,
  FORBIDDEN_DIR_RE,
  FORBIDDEN_FILE_RE,
  PROJECTIONS,
  ROOT_ALLOWED,
} from '../policy.mjs'

export const id = 'generated'
export const title = '生成投影、仓库卫生、固定读、技能路由、文档验真'
export const scopes = ['foundation/tools', 'foundation/kernel/design', 'foundation/frontends/web/react/ui', 'foundation/文档', 'foundation/技能']

export function run(ctx) {
  for (const [script, label] of PROJECTIONS) {
    const file = ctx.abs(`foundation/tools/${script}`)
    if (!fs.existsSync(file)) {
      ctx.add(id, null, null, `缺少生成器：tools/${script}（${label}）`)
      continue
    }
    const result = spawnSync(process.execPath, [file, '--check'], { cwd: ctx.root, encoding: 'utf8' })
    if (result.status !== 0) {
      const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().split('\n').slice(-4).join(' / ')
      ctx.add(id, null, null, `生成投影过期：${label}${detail ? `（${detail}）` : ''}`)
    }
  }

  const allFiles = ctx.walk('.')
  for (const file of allFiles) {
    const rel = ctx.rel(file)
    const segments = rel.split('/')
    const forbiddenDir = segments.find((segment) => FORBIDDEN_DIR_RE.test(segment))
    const forbiddenFile = FORBIDDEN_FILE_RE.test(path.basename(file)) ? path.basename(file) : ''
    if (forbiddenDir || forbiddenFile) ctx.add(id, rel, null, '禁止归档/历史路径')
  }

  for (const file of ctx.walk('foundation/文档')) {
    const rel = ctx.rel(file)
    // macOS 在 Finder 里打开目录就会生成 .DS_Store，不属于文档内容，直接跳过。
    if (path.basename(file) === '.DS_Store') continue
    if (path.extname(file).toLowerCase() !== '.md') ctx.add(id, rel, null, 'docs 只允许 .md')
    if (/^(日志|决策日志)\.md$|CHANGELOG|HISTORY/.test(path.basename(file))) ctx.add(id, rel, null, 'docs 不放历史文件')
  }

  // 根目录表面：名单写在 policy 的 ROOT_ALLOWED，规矩写在 docs/control-plane.md。
  // 名单外冒出来的东西算偏差，不给"提醒"这种半档。
  for (const entry of fs.readdirSync(ctx.root, { withFileTypes: true })) {
    if (ROOT_ALLOWED.has(entry.name)) continue
    ctx.add(
      id,
      entry.name,
      null,
      `根目录出现未登记条目：${entry.name}（先读 foundation/文档/控制面.md：归位、或登记进 ROOT_ALLOWED）`,
    )
  }

  for (const [file, cap] of Object.entries(FIXED_READ_CAPS)) {
    if (!ctx.exists(file)) {
      ctx.add(id, null, null, `缺少固定读文件：${file}`)
      continue
    }
    const lines = ctx.lines(file).length
    if (lines > cap) ctx.add(id, file, null, `${lines} 行，超过上限 ${cap}`)
  }

  // 地基仓库只校验自己的适配技能；通用控制面 AGENTS/ 是独立仓库，由自身门禁负责。
  const skillsRoot = ctx.abs('foundation/技能/skills')
  const skillDirs = fs.existsSync(skillsRoot)
    ? fs.readdirSync(skillsRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    : []
  const skillNames = new Set()
  for (const name of skillDirs) {
    const file = `foundation/技能/${name}/SKILL.md`
    if (!ctx.exists(file)) {
      ctx.add(id, null, null, `技能缺 SKILL.md：${file}`)
      continue
    }
    const declared = /^name:\s*(.+)$/m.exec(ctx.read(file))?.[1]?.trim()
    if (declared !== name) ctx.add(id, file, null, `技能 name 与目录不一致：${name} -> ${declared ?? '缺少'}`)
    skillNames.add(name)
  }
  const routerFile = 'foundation/技能/README.md'
  if (ctx.exists(routerFile)) {
    const routed = new Set([...ctx.read(routerFile).matchAll(/skills\/([a-z0-9-]+)\/SKILL\.md/g)].map((match) => match[1]))
    for (const name of skillNames) if (!routed.has(name)) ctx.add(id, routerFile, null, `未路由地基适配技能：${name}`)
    for (const name of routed) if (!skillNames.has(name)) ctx.add(id, routerFile, null, `地基适配层路由了不存在的技能：${name}`)
  } else {
    ctx.add(id, null, null, `缺少 ${routerFile}`)
  }
  // 根 AGENTS.md 只做启动指针：必须指向独立控制面，且不能把它写成地基专属。
  const boot = 'AGENTS.md'
  if (ctx.exists(boot)) {
    const text = ctx.read(boot)
    if (!text.includes('AGENTS/README.md')) ctx.add(id, boot, null, '根启动指针未指向 AGENTS/README.md')
    if (/地基.{0,8}控制面|控制面.{0,8}地基/.test(text)) ctx.add(id, boot, null, '根启动指针把通用控制面写成地基专属')
  }

  checkDocTruth(ctx)
  checkPassportPaths(ctx)
}

/**
 * 护照是 JSON，doc-truth 只扫 .md 覆盖不到（008 决策记录的缺口）。
 * 这里补上：护照 tests/docs/contract 里声明的路径必须真实存在，
 * 防止 check-*.mjs / asset-os.md 这类死引用再次潜入。
 */
function checkPassportPaths(ctx) {
  const dir = 'foundation/kernel/design/passports'
  const files = ctx.walk(dir, /\.passport\.json$/)
  for (const file of files) {
    const rel = ctx.rel(file)
    let obj
    try { obj = JSON.parse(ctx.read(rel)) } catch (e) {
      ctx.add(id, rel, null, `护照 JSON 解析失败：${e?.message ?? e}`)
      continue
    }
    for (const key of ['tests', 'docs']) {
      if (!Array.isArray(obj[key])) continue
      obj[key].forEach((entry, i) => {
        if (typeof entry !== 'string' || entry.includes('*') || /^https?:/.test(entry)) return
        if (!ctx.exists(entry)) {
          ctx.add(id, rel, i + 1, `护照 ${key} 路径不存在：${entry}`)
        }
      })
    }
  }
}

function checkDocTruth(ctx) {
  const basenames = new Set(ctx.walk('.').map((file) => path.basename(file)))
  const docFiles = [
    ...['README.md', 'AGENTS.md', '规则.md'].filter((file) => ctx.exists(file)),
    ...ctx.walk('foundation/文档', /\.md$/),
    ...ctx.walk('foundation/技能', /\.md$/),
    ...AXES.flatMap((axis) => ctx.walk(axis, /\.md$/)),
  ]
  const seen = new Set()
  for (const file of docFiles) {
    const rel = ctx.rel(file)
    if (seen.has(rel)) continue
    seen.add(rel)
    if (DOC_TRUTH_SKIP_DIRS.some((dir) => rel.startsWith(dir))) continue
    ctx.lines(file).forEach((line, index) => {
      if (!/反例|例如|不存在|占位|示意/.test(line)) {
        for (const match of line.matchAll(/`([^`\n]+)`/g)) {
          let token = match[1].trim()
          if (!token || token.includes(' ') || token.includes('http') || token.includes('<') || token.includes('>')) continue
          if (token.includes('*') || token.includes('|') || token.includes('...') || token.includes('{') || token.includes('}')) continue
          if (token.startsWith('--') || token.startsWith('pnpm ') || token.startsWith('npm ') || token.startsWith('node ') || token.startsWith('npx ')) continue
          token = token.replace(/[.,;:）)]+$/, '').replace(/:\d+$/, '').split('#')[0].split('?')[0]
          if (!token) continue
          if (!token.includes('/')) {
            if (/^check-[\w-]+$/.test(token)) ctx.add(id, rel, index + 1, `旧门禁名已收敛，改用 verify.mjs：${token}`)
            else if (/^[\w.-]+\.(mjs|ts|tsx|json|md|css)$/.test(token) && !basenames.has(token)) ctx.add(id, rel, index + 1, `文档文件名不存在：${token}`)
            continue
          }
          if (['foundation/kernel', 'projects', 'foundation/frontends', 'foundation/backends', 'foundation/deploys'].filter((axis) => token.includes(axis)).length >= 3) continue
          if (!DOC_PATH_PREFIXES.some((prefix) => token.startsWith(prefix)) && !DOC_PATH_SUFFIX_RE.test(token)) continue
          const fromRoot = ctx.exists(token)
          const fromDoc = ctx.exists(path.join(path.dirname(rel), token))
          if (!fromRoot && !fromDoc) ctx.add(id, rel, index + 1, `文档路径不存在：${token}`)
        }
      }

      for (const match of line.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        let target = match[1].trim()
        if (!target || /^(https?:|mailto:|#|\/\/)/.test(target)) continue
        target = target.split('#')[0].split('?')[0]
        if (!target) continue
        try { target = decodeURIComponent(target) } catch { /* 保留原样 */ }
        if (ctx.exists(target) || ctx.exists(path.join(path.dirname(rel), target))) continue
        ctx.add(id, rel, index + 1, `文档链接失效：${match[1]}`)
      }

      const command = line.match(/^\s*(?:\$ )?(node (?:foundation\/)?tools\/([\w.-]+)|npm run ([\w:-]+)|pnpm ([\w:-]+))/)
      if (!command) return
      if (command[2]) {
        if (!ctx.exists(`foundation/tools/${command[2]}`)) ctx.add(id, rel, index + 1, `文档命令不存在：foundation/tools/${command[2]}`)
      } else if (command[3]) {
        const scripts = JSON.parse(ctx.read('package.json')).scripts ?? {}
        if (!(command[3] in scripts)) ctx.add(id, rel, index + 1, `文档脚本不存在：npm run ${command[3]}`)
      } else if (command[4]) {
        const scripts = JSON.parse(ctx.read('package.json')).scripts ?? {}
        const builtin = new Set(['install', 'dev', 'test', 'build', 'exec'])
        if (!(command[4] in scripts) && !builtin.has(command[4])) ctx.add(id, rel, index + 1, `文档脚本不存在：pnpm ${command[4]}`)
      }
    })
  }
}