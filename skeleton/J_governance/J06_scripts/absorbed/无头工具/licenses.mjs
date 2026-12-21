/**
 * 许可共享库（供 check-license.mjs 与 build-notices.mjs 复用）。
 * 扫描 pnpm 安装树（含传递依赖），归一化 license 字段。
 * 白名单 = 宽松许可：可商用、可闭源分发、无传染性。
 * CC-BY-4.0 仅用于数据类包（如 caniuse-lite），义务是署名，NOTICES 必须收录。
 */
import { readdirSync, readFileSync, statSync, existsSync, realpathSync } from 'node:fs'
import path from 'node:path'

export const ALLOWED = new Set([
  'MIT',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'CC-BY-4.0',
])

/** license 字段可能是字符串 / {type} / licenses 数组 / 双许可表达式 */
export function normalizeLicense(pkg) {
  let raw = pkg.license ?? pkg.licenses
  if (Array.isArray(raw)) raw = raw.map((l) => (typeof l === 'object' ? l.type : l)).join(' OR ')
  if (raw && typeof raw === 'object') raw = raw.type
  if (typeof raw !== 'string' || raw.trim() === '') return 'UNKNOWN'
  return raw.trim()
}

/** 表达式（A OR B / A AND B / 括号）逐段判：每一段都必须在白名单内 */
export function isAllowed(license) {
  if (/^SEE LICENSE IN/i.test(license)) return false
  const parts = license
    .replace(/[()]/g, ' ')
    .split(/\s+(?:OR|AND)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)
  return parts.length > 0 && parts.every((p) => ALLOWED.has(p))
}

/** 扫描 node_modules/.pnpm 下所有已安装包的 package.json，按 name@version 去重 */
export function collectInstalled(root) {
  const pnpmDir = path.join(root, 'node_modules', '.pnpm')
  if (!statSync(pnpmDir, { throwIfNoEntry: false })?.isDirectory()) return []
  const seen = new Map()
  for (const entry of readdirSync(pnpmDir)) {
    const nm = path.join(pnpmDir, entry, 'node_modules')
    if (!existsSync(nm)) continue
    for (const scope of readdirSync(nm)) {
      const base = path.join(nm, scope)
      const pkgs = scope.startsWith('@')
        ? readdirSync(base).map((p) => path.join(base, p))
        : [base]
      for (const p of pkgs) {
        const pj = path.join(p, 'package.json')
        if (!existsSync(pj)) continue
        try {
          const j = JSON.parse(readFileSync(pj, 'utf8'))
          if (!j.name || !j.version) continue
          const key = `${j.name}@${j.version}`
          if (seen.has(key)) continue
          const dir = realpathSync(p)
          const licenseFile = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f)) ?? null
          const repo = typeof j.repository === 'string' ? j.repository : j.repository?.url ?? ''
          seen.set(key, {
            name: j.name,
            version: j.version,
            license: normalizeLicense(j),
            dir,
            licenseFile: licenseFile ? path.join(dir, licenseFile) : null,
            repo: repo.replace(/^git\+/, '').replace(/\.git$/, ''),
          })
        } catch {
          /* 坏 package.json 跳过，由 check-license 的 UNKNOWN 兜底 */
        }
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** 从 LICENSE 文件提取版权行（最多 3 行） */
export function copyrightLines(pkg) {
  if (!pkg.licenseFile) return []
  try {
    return readFileSync(pkg.licenseFile, 'utf8')
      .split('\n')
      .filter((l) => /copyright|\(c\)|©/i.test(l))
      .slice(0, 3)
      .map((l) => l.trim())
  } catch {
    return []
  }
}