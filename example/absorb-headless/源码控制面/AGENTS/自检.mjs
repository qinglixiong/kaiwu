import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname)
const errors = []
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')
const exists = (f) => fs.existsSync(path.join(root, f))
const selftest = process.argv.includes('--selftest')

const ROLE_SECTIONS = ['目标与输入', '交付物 schema', '行业方法（出处）', '检查清单', '常见困境 → 解法', '自检']
const FLOW_SECTIONS = ['形状', '何时用', '硬约束', '出处', '自检']
const SKILL_FIELDS = ['name', 'description', 'when']
const DOC_FIELDS = ['type', 'reader', 'read_before', 'read_next', 'owner', 'serves']
const DOC_TYPES = { '教程': 'tutorial', '指南': 'how-to', '参考': 'reference', '解释': 'explanation', '工作区': 'reference' }
const SOURCE_RE = /(arXiv|ICLR|ACL|Anthropic|Microsoft|OWASP|STRIDE|DORA|Nielsen|WCAG|Google|RBAD|Diátaxis|Spec Kit|1Password|Veracode|Scrum|BABOK|INVEST|C4)/

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text)
  if (!m) return null
  const obj = {}
  for (const line of m[1].split('\n')) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line)
    if (kv) obj[kv[1]] = kv[2].trim()
  }
  return obj
}

function heads(text) {
  return [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim())
}

function section(text, heading) {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.trim() === '## ' + heading)
  if (start < 0) return ''
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l))
  return lines.slice(start, end < 0 ? undefined : end).join('\n')
}

function checkRole(name, text, out) {
  const fm = frontmatter(text)
  if (!fm) { out.push(`角色 ${name} 缺 frontmatter`); return }
  if (fm.name !== name) out.push(`角色 name 与目录不一致：${name} -> ${fm.name ?? '缺少'}`)
  const h = heads(text)
  for (const s of ROLE_SECTIONS) if (!h.some((x) => x === s || x.startsWith(s + '（') || x.startsWith(s + '('))) out.push(`角色 ${name} 缺章节：## ${s}`)
  if (!SOURCE_RE.test(section(text, '行业方法（出处）'))) out.push(`角色 ${name} 缺可引用出处`)
  if (/foundation\//.test(text)) out.push(`角色不应写死地基路径：角色/${name}/SKILL.md`)
}

function checkFlow(name, text, out) {
  const fm = frontmatter(text)
  if (!fm) { out.push(`控制流 ${name} 缺 frontmatter`); return }
  if (fm.name !== name) out.push(`控制流 name 与目录不一致：${name} -> ${fm.name ?? '缺少'}`)
  const h = heads(text)
  for (const s of FLOW_SECTIONS) if (!h.some((x) => x === s || x.startsWith(s + '（') || x.startsWith(s + '('))) out.push(`控制流 ${name} 缺章节：## ${s}`)
  if (!/Anthropic|Cognition|Microsoft|OpenAI/.test(section(text, '出处'))) out.push(`控制流 ${name} 缺一手出处`)
  if (/foundation\//.test(text)) out.push(`控制流不应写死地基路径：控制流/${name}/SKILL.md`)
}

function checkSkill(name, text, out) {
  const fm = frontmatter(text)
  if (!fm) { out.push(`技能 ${name} 缺 frontmatter`); return }
  if (fm.name !== name) out.push(`技能 name 与目录不一致：${name} -> ${fm.name ?? '缺少'}`)
  for (const k of SKILL_FIELDS) if (!fm[k]) out.push(`技能 ${name} 缺字段：${k}`)
  if (/foundation\//.test(text)) out.push(`通用技能不应写死地基路径：技能/${name}/SKILL.md`)
}

function checkDoc(rel, text, docSet, skillNames, out) {
  const fm = frontmatter(text)
  if (!fm) { out.push(`文档缺 frontmatter：${rel}`); return }
  for (const k of DOC_FIELDS) if (!fm[k]) out.push(`文档 ${rel} 缺 frontmatter 字段：${k}`)
  const dir = rel.split('/')[0]
  if (fm.type && DOC_TYPES[dir] && fm.type !== DOC_TYPES[dir]) out.push(`文档 ${rel} 类型与目录不符：${fm.type} 应为 ${DOC_TYPES[dir]}`)
  for (const field of ['read_before', 'read_next']) {
    const items = /^\[(.*)\]$/.exec(fm[field] ?? '')?.[1]?.split(',').map((s) => s.trim()).filter(Boolean) ?? []
    for (const item of items) if (!docSet.has(item)) out.push(`文档 ${rel} 的 ${field} 指向不存在的文档：${item}`)
  }
  if (fm.owner && skillNames.size && !skillNames.has(fm.owner)) out.push(`文档 ${rel} 的维护技能不存在：${fm.owner}`)
}

function checkDocEntry(entry, docPaths, out) {
  for (const rel of docPaths) if (!entry.includes(`文档/${rel}`)) out.push(`文档入口未登记：文档/${rel}`)
  for (const s of ['文档/教程/', '文档/指南/', '文档/参考/', '文档/解释/']) if (!entry.includes(s)) out.push(`文档入口缺分区：${s}`)
  if (!entry.includes('贯穿全程的纪律')) out.push('文档入口未指向落点纪律：文档/README.md')
}

function checkRoleRegistry(text, out) {
  for (const field of ['product-manager', 'business-analyst', 'ux-designer', 'architect', 'engineer', 'reviewer', 'security', 'sre', 'tech-writer', 'final-auditor']) {
    if (!text.includes(field)) out.push(`角色注册表缺关键角色：${field}`)
  }
  if (!text.includes('AUDIT_PASSED') || !text.includes('AUDIT_REJECTED')) out.push('角色注册表缺终审结论契约')
}

function checkBlackboard(text, out) {
  for (const s of ['制品区', '事件流', '订阅视图', '引用']) if (!text.includes(s)) out.push(`黑板缺要点：${s}`)
  if (!/MetaGPT|OpenHands|Cognition|Anthropic/.test(text)) out.push('黑板缺一手依据')
}

function checkSlotNames(name, names, placement, out) {
  for (const d of names) if (placement.retiredSlots.includes(d)) out.push(`退役槽位仍在：${name}/${d}`)
  for (const d of names) if (!placement.docsRoots[name].includes(d)) out.push(`未登记槽位：${name}/${d}（登记进 AGENTS/文档/归位表.json）`)
}

function checkDocTree(placement, out) {
  for (const key of Object.keys(placement.docsRoots)) {
    const dir = key.startsWith('AGENTS/') ? path.join(root, key.slice(7)) : path.join(root, '..', key)
    if (!fs.existsSync(dir)) { out.push(`文档树缺失：${key}`); continue }
    const dirs = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
    checkSlotNames(key, dirs, placement, out)
  }
}

function walk(dir, base = '') {
  const out = []
  if (!fs.existsSync(path.join(root, dir))) return out
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...walk(`${dir}/${e.name}`, rel))
    else if (e.name.endsWith('.md')) out.push(rel)
  }
  return out
}

function dirsOf(dir) {
  return fs.existsSync(path.join(root, dir))
    ? fs.readdirSync(path.join(root, dir), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
    : []
}

for (const f of ['README.md', 'AGENTS.md', '文档/README.md', '文档/教程/第一次开工.md',
  '文档/指南/项目开发流程.md', '文档/参考/架构预期.md', '文档/解释/体系定位.md',
  '技能/README.md', '控制流/README.md', '角色/README.md', '黑板/README.md']) {
  if (!exists(f)) errors.push(`缺入口：${f}`)
}

const roles = dirsOf('角色')
for (const name of roles) {
  const file = `角色/${name}/SKILL.md`
  if (!exists(file)) { errors.push(`角色缺 SKILL.md：${file}`); continue }
  checkRole(name, read(file), errors)
}
const roleRegistry = exists('角色/README.md') ? read('角色/README.md') : ''
checkRoleRegistry(roleRegistry, errors)

const flows = dirsOf('控制流')
for (const name of flows) {
  const file = `控制流/${name}/SKILL.md`
  if (!exists(file)) { errors.push(`控制流缺 SKILL.md：${file}`); continue }
  checkFlow(name, read(file), errors)
}

const skills = dirsOf('技能')
const skillNames = new Set(skills)
for (const name of skills) {
  const file = `技能/${name}/SKILL.md`
  if (!exists(file)) { errors.push(`技能缺 SKILL.md：${file}`); continue }
  checkSkill(name, read(file), errors)
}
const skillRouter = exists('技能/README.md') ? read('技能/README.md') : ''
for (const name of skills) if (!skillRouter.includes(`${name}/SKILL.md`)) errors.push(`技能未路由：${name}`)
for (const m of skillRouter.matchAll(/([a-z0-9-]+)\/SKILL\.md/g)) if (!skillNames.has(m[1])) errors.push(`路由了不存在的技能：${m[1]}`)

const blackboard = exists('黑板/README.md') ? read('黑板/README.md') : ''
checkBlackboard(blackboard, errors)

let placement = null
if (!exists('文档/归位表.json')) errors.push('缺归位表：文档/归位表.json')
else {
  try { placement = JSON.parse(read('文档/归位表.json')) } catch { errors.push('归位表.json 不是合法 JSON') }
  if (placement) checkDocTree(placement, errors)
}

const docPaths = walk('文档').filter((rel) => rel !== 'README.md')
const docSet = new Set(docPaths)
for (const rel of docPaths) {
  const text = read(`文档/${rel}`)
  checkDoc(rel, text, docSet, skillNames, errors)
  if (/\b(foundation|projects)\//.test(text)) errors.push(`通用文档不应写死地基/项目路径：文档/${rel}`)
}
if (exists('文档/README.md')) checkDocEntry(read('文档/README.md'), docPaths, errors)
for (const dir of ['README.md', 'AGENTS.md']) if (/foundation\//.test(exists(dir) ? read(dir) : '')) errors.push(`${dir} 不应写死地基路径`)

if (selftest) {
  let failed = false
  const clean = []
  checkRoleRegistry(roleRegistry, clean)
  for (const name of roles) checkRole(name, read(`角色/${name}/SKILL.md`), clean)
  for (const name of flows) checkFlow(name, read(`控制流/${name}/SKILL.md`), clean)
  for (const name of skills) checkSkill(name, read(`技能/${name}/SKILL.md`), clean)
  checkBlackboard(blackboard, clean)
  if (placement) checkDocTree(placement, clean)
  for (const rel of docPaths) checkDoc(rel, read(`文档/${rel}`), docSet, skillNames, clean)
  checkDocEntry(read('文档/README.md'), docPaths, clean)
  if (clean.length) { console.error('反向自检失败：真实文件本应无错', clean); failed = true }
  const cases = [
    { label: '角色缺交付物章节', expected: '角色 engineer 缺章节：## 交付物 schema',
      run: (o) => checkRole('engineer', read('角色/engineer/SKILL.md').replace('## 交付物 schema', '## 交付物'), o) },
    { label: '角色缺出处', expected: '角色 engineer 缺可引用出处',
      run: (o) => checkRole('engineer', read('角色/engineer/SKILL.md').replace(section(read('角色/engineer/SKILL.md'), '行业方法（出处）'), ''), o) },
    { label: '角色注册表漏角色', expected: '角色注册表缺关键角色：final-auditor',
      run: (o) => checkRoleRegistry(roleRegistry.replaceAll('final-auditor', 'final-X'), o) },
    { label: '控制流缺硬约束', expected: '控制流 chain 缺章节：## 硬约束',
      run: (o) => checkFlow('chain', read('控制流/chain/SKILL.md').replace('## 硬约束', '## 约束'), o) },
    { label: '技能缺触发条件', expected: '技能 communication 缺字段：when',
      run: (o) => checkSkill('communication', read('技能/communication/SKILL.md').replace(/^when:.*$/m, ''), o) },
    { label: '黑板缺事件流', expected: '黑板缺要点：事件流',
      run: (o) => checkBlackboard(blackboard.replaceAll('事件流', '流水记录').replaceAll('OpenHands', 'X'), o) },
    { label: '文档缺字段', expected: '文档 教程/第一次开工.md 缺 frontmatter 字段：serves',
      run: (o) => checkDoc('教程/第一次开工.md', read('文档/教程/第一次开工.md').replace(/^serves:.*$/m, ''), docSet, skillNames, o) },
    { label: '文档入口漏登记', expected: '文档入口未登记：文档/教程/第一次开工.md',
      run: (o) => checkDocEntry(read('文档/README.md').replace('`文档/教程/第一次开工.md`', '`文档/教程/别的.md`'), docPaths, o) },
    { label: '退役槽位判红', expected: '退役槽位仍在：foundation/文档/决策',
      run: (o) => checkSlotNames('foundation/文档', ['决策'], placement, o) },
    { label: '工作区槽位已退役', expected: '退役槽位仍在：foundation/文档/工作区',
      run: (o) => checkSlotNames('foundation/文档', ['工作区'], placement, o) },
  ]
  for (const { label, expected, run } of cases) {
    const out = []
    run(out)
    if (!out.includes(expected)) { console.error(`✗ 反向自检：${label} 未被守卫抓住（期望 ${expected}，实际 ${out.join('; ')}）`); failed = true }
    else console.log(`✓ 反向自检：${label} 被守卫抓住`)
  }
  if (failed) process.exit(1)
  console.log('反向自检通过：角色、控制流、技能、黑板与文档守卫可判红')
  process.exit(0)
}

if (errors.length) {
  console.error(`AGENTS 自检失败（${errors.length} 处）：`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}
console.log(`AGENTS 自检通过：${roles.length} 个角色、${flows.length} 种控制流、${skills.length} 个技能、${docPaths.length} 篇文档、${Object.keys(placement?.docsRoots ?? {}).length} 棵文档树归位校验`)
