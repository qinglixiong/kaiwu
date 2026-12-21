#!/usr/bin/env node
/**
 * 从组件 TSX 的 Props 接口自动生成属性表（组件页“属性”页签用）。
 * 只读源码 AST，不手写 props 清单；新增/改 props 后重跑即同步。
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const dir = path.join(root, 'foundation/frontends/web/react/ui/components')
const check = process.argv.includes('--check')

function docOf(node) {
  const ranges = ts.getLeadingCommentRanges(node.getFullText ? node.getSourceFile().text : '', node.getFullStart()) ?? []
  const text = ranges.map((r) => node.getSourceFile().text.slice(r.pos, r.end)).join('\n')
  return text.replace(/\/\*\*?|\*\/|\n\s*\*/g, '').replace(/^\s*\*?\s?/gm, '').trim()
}

const api = {}
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.tsx')).sort()) {
  const name = file.replace(/\.tsx$/, '').toLowerCase()
  const filePath = path.join(dir, file)
  const source = ts.createSourceFile(file, fs.readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true)
  const props = []
  const defaults = new Map()

  const visit = (node) => {
    if (ts.isInterfaceDeclaration(node) && /Props$/.test(node.name.text)) {
      for (const member of node.members) {
        if (!ts.isPropertySignature(member) || !member.name) continue
        const propName = member.name.getText(source)
        props.push({
          name: propName,
          type: member.type ? member.type.getText(source) : 'unknown',
          optional: Boolean(member.questionToken),
          description: docOf(member),
        })
      }
    }
    if (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) {
      const params = node.parameters ?? (node.initializer && node.initializer.parameters)
      if (params && params[0] && ts.isObjectBindingPattern(params[0].name)) {
        for (const element of params[0].name.elements) {
          if (element.initializer) {
            defaults.set(element.propertyName?.getText(source) ?? element.name.getText(source), element.initializer.getText(source))
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  if (props.length > 0) {
    api[name] = props.map((p) => ({ ...p, default: defaults.get(p.name) ?? (p.optional ? '—' : '必填') }))
  }
}

const out = path.join(root, 'foundation/frontends/web/react/ui/component-api.json')
const json = JSON.stringify({ schemaVersion: 1, generatedBy: 'foundation/tools/build-component-api.mjs', components: api }, null, 2) + '\n'
if (check) {
  const current = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : ''
  if (current !== json) {
    console.error('✗ component-api 与组件 Props 不同步（请跑 node foundation/tools/build-component-api.mjs）')
    process.exit(1)
  }
  console.log('✓ build-component-api: 属性表与组件 Props 同步')
} else {
  fs.writeFileSync(out, json)
  console.log(`✓ build-component-api: ${Object.keys(api).length} 个组件属性表已生成`)
}
