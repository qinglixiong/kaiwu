/**
 * 验证体系共用工具：一次走目录、解析导入、读取文件、收集诊断。
 * 只做机制，不放规则；规则住 checks/，易变数据住 policy.mjs。
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { IGNORE_DIRS } from './policy.mjs'

export function createContext(root) {
  const files = new Map()
  const importCache = new Map()
  const errors = []
  const warnings = []

  const rel = (abs) => path.relative(root, abs).split(path.sep).join('/')
  const abs = (p) => path.isAbsolute(p) ? p : path.join(root, p)
  const exists = (p) => fs.existsSync(abs(p))
  const read = (p) => {
    const key = abs(p)
    if (!files.has(key)) files.set(key, fs.readFileSync(key, 'utf8'))
    return files.get(key)
  }
  const lines = (p) => read(p).split('\n')

  function walk(dir, exts) {
    const out = []
    const start = abs(dir)
    if (!fs.statSync(start, { throwIfNoEntry: false })?.isDirectory()) return out
    const stack = [start]
    while (stack.length) {
      const current = stack.pop()
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        if (IGNORE_DIRS.has(entry.name)) continue
        const full = path.join(current, entry.name)
        if (entry.isDirectory()) stack.push(full)
        else if (!exts || exts.test(entry.name)) out.push(full)
      }
    }
    return out.sort()
  }

  function collectImports(file, includeTypeOnly) {
    const key = abs(file)
    const cacheKey = `${key}|${includeTypeOnly}`
    if (importCache.has(cacheKey)) return importCache.get(cacheKey)
    const text = read(key)
    const kind = key.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const source = ts.createSourceFile(key, text, ts.ScriptTarget.Latest, true, kind)
    const specs = []
    const push = (value) => { if (value && !specs.includes(value)) specs.push(value) }

    for (const statement of source.statements) {
      if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
        const clause = statement.importClause
        if (!includeTypeOnly) {
          if (clause?.isTypeOnly) continue
          if (clause && !clause.name && clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
            if (!clause.namedBindings.elements.some((element) => !element.isTypeOnly)) continue
          }
        }
        push(statement.moduleSpecifier.text)
      } else if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
        if (!includeTypeOnly) {
          if (statement.isTypeOnly) continue
          if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
            if (!statement.exportClause.elements.some((element) => !element.isTypeOnly)) continue
          }
        }
        push(statement.moduleSpecifier.text)
      } else if (ts.isImportEqualsDeclaration(statement) && ts.isExternalModuleReference(statement.moduleReference) && ts.isStringLiteral(statement.moduleReference.expression)) {
        push(statement.moduleReference.expression.text)
      }
    }

    const visit = (node) => {
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length && ts.isStringLiteral(node.arguments[0])) {
        push(node.arguments[0].text)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)

    importCache.set(cacheKey, specs)
    return specs
  }

  const importsOf = (file) => collectImports(file, false)
  const allImportsOf = (file) => collectImports(file, true)

  function resolveSpecifier(fromFile, spec) {
    if (spec.startsWith('@')) {
      const hit = spec.match(/^@(kernel|projects|frontends|backends|deploys)\/(.*)$/)
      if (hit) return `${hit[1]}/${hit[2]}`
      return null
    }
    if (spec.startsWith('.')) {
      const resolved = path.resolve(path.dirname(abs(fromFile)), spec)
      return rel(resolved)
    }
    return null
  }

  const add = (check, file, line, message, fix) => errors.push({ check, file, line, message, fix })
  const warn = (check, file, line, message, fix) => warnings.push({ check, file, line, message, fix })

  return { root, rel, abs, exists, read, lines, walk, importsOf, allImportsOf, resolveSpecifier, errors, warnings, add, warn }
}

export function lineAt(text, index) {
  return text.slice(0, index).split('\n').length
}

export function hasSource(ctx, dir) {
  return ctx.walk(dir, /\.(ts|tsx|css|json|md|mjs)$/).length > 0
}

export function formatFinding(item) {
  const where = item.file ? `${item.file}${item.line ? `:${item.line}` : ''}` : ''
  return `${where ? `${where} ` : ''}${item.message}${item.fix ? `（${item.fix}）` : ''}`
}