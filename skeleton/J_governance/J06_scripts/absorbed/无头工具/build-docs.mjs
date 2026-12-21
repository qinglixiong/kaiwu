#!/usr/bin/env node
/**
 * build-docs.mjs — 单一真相源的“投影”生成器（丙·全量生成）。
 *
 * 事实只住一处，本脚本把它们投影成人与 AI 各自需要的视图：
 *   - 组件数据/血统 → kernel/design/components/<组件>/<方案>/contract.json
 *   - 组件意图元数据 → tools/discovery.seed.json
 *   - 规则宪法       → 规则.md
 *   - 目录/选项      → 文件系统本身
 * 产出（均为生成物，勿手改）：
 *   - foundation/frontends/web/react/ui/registry.json  组件注册表索引（A：供 find-component.mjs 检索、画廊读取）
 *   - llms.txt                AI 入口（结构/组件/选项/门禁/接口契约，全部扫描或取自真相源）
 *   - foundation/接口契约.md   条款式逐缝契约汇总（端口 + 适配器 + 部署，缺契约即抛错）
 *
 * 用法：node foundation/tools/build-docs.mjs [--check]
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '../..')
const check = process.argv.includes('--check')

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const dirs = (p) => fs.existsSync(p) ? fs.readdirSync(p).filter((n) => fs.statSync(path.join(p, n)).isDirectory()).sort() : []

// ---- 扫描真相源 ----
const specsRoot = path.join(root, 'foundation/kernel/design/components')
const seed = readJson(path.join(root, 'foundation/tools/discovery.seed.json')).components
const componentsDir = path.join(root, 'foundation/frontends/web/react/ui/components')
const bindingFiles = new Map(
  fs.readdirSync(componentsDir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => [f.replace(/\.tsx$/, '').toLowerCase(), f.replace(/\.tsx$/, '')]),
)

const components = []
for (const comp of dirs(specsRoot)) {
  if (comp === 'primitives' || comp === 'shell') continue // 原语与外壳非基层组件，单列
  const variants = []
  for (const v of dirs(path.join(specsRoot, comp))) {
    const cf = path.join(specsRoot, comp, v, 'contract.json')
    const contract = fs.existsSync(cf) ? readJson(cf) : {}
    variants.push({
      name: v,
      contractPath: `foundation/kernel/design/components/${comp}/${v}/contract.json`,
      specPath: `foundation/kernel/design/components/${comp}/${v}/spec.ts`,
      provenance: contract.provenance?.mode ?? 'unknown',
    })
  }
  const meta = seed[comp] ?? {}
  components.push({
    name: comp,
    zh: meta.zh ?? comp,
    category: meta.category ?? 'misc',
    summary: meta.summary ?? '',
    useCases: meta.useCases ?? [],
    searchTerms: meta.searchTerms ?? [],
    aliases: meta.aliases ?? [],
    notFor: meta.notFor ?? '',
    examples: meta.examples ?? [],
    caveat: meta.caveat ?? '',
    binding: bindingFiles.has(comp) ? `foundation/frontends/web/react/ui/components/${bindingFiles.get(comp)}.tsx` : null,
    variants,
  })
}
components.sort((a, b) => a.name.localeCompare(b.name))

const CATEGORY_ORDER = ['general', 'layout', 'navigation', 'input', 'data', 'feedback']
const CATEGORY_LABELS = {
  general: '通用', layout: '布局', navigation: '导航', input: '数据录入', data: '数据展示', feedback: '反馈', misc: '其他',
}
const registry = {
  schemaVersion: 1,
  generatedBy: 'foundation/tools/build-docs.mjs',
  total: components.length,
  totalVariants: components.reduce((sum, c) => sum + c.variants.length, 0),
  categories: CATEGORY_ORDER.filter((key) => components.some((c) => c.category === key)),
  categoryLabels: CATEGORY_LABELS,
  components,
}

// ---- 选项扫描 ----
const tokens = dirs(path.join(root, 'foundation/kernel/design/tokens'))
const themes = dirs(path.join(root, 'foundation/kernel/design/themes'))
const layouts = dirs(path.join(root, 'foundation/frontends/web/react/shell/layouts'))
const frontendList = dirs(path.join(root, 'foundation', 'frontends')).sort()
const backendList = dirs(path.join(root, 'foundation', 'backends')).sort()
const deployList = dirs(path.join(root, 'foundation', 'deploys')).sort()
const gates = fs.existsSync(path.join(root, 'foundation/tools/verify/checks'))
  ? fs.readdirSync(path.join(root, 'foundation/tools/verify/checks')).filter((f) => f.endsWith('.mjs')).map((f) => f.replace('.mjs', '')).sort()
  : []
const gateRows = gates.map((name) => {
  const text = fs.readFileSync(path.join(root, 'foundation/tools/verify/checks', `${name}.mjs`), 'utf8')
  const gateId = /^export const id = '([^']+)'/m.exec(text)?.[1] ?? name
  const gateTitle = /^export const title = '([^']+)'/m.exec(text)?.[1] ?? ''
  return `- \`${gateId}\` — ${gateTitle}`
})
const gatesDoc = [
  '# 门禁目录',
  '',
  '> ⚙️ 本文件由 foundation/tools/build-docs.mjs 从 foundation/tools/verify/checks/*.mjs 生成，勿手改。',
  '',
  ...gateRows,
  '',
].join('\n')

// ---- 规则标题取自 规则.md ----
const specMd = fs.readFileSync(path.join(root, '规则.md'), 'utf8')
const rules = [...specMd.matchAll(/^## \d+\.\s*(.+)$/gm)].map((m) => m[1].trim())

// ---- 接口契约收集（条款式，体裁见 foundation/文档/规格/接口契约体裁推广.md）----
// 真相源 = 每条"缝"旁的 contract.md：端口是单文件（<名>.ts ↔ <名>.contract.md），
// backends / deploys 是目录（<目录>/contract.md）。缺契约 = 红灯，生成物过期 --check 红灯。
const portFiles = fs.readdirSync(path.join(root, 'foundation/kernel/ports')).filter((f) => f.endsWith('.ts')).sort()
for (const f of portFiles) {
  const p = path.join(root, 'foundation/kernel/ports', f.replace(/\.ts$/, '.contract.md'))
  if (!fs.existsSync(p)) throw new Error(`缺接口契约：${path.relative(root, p)}（每个 ports/*.ts 必须有同名 .contract.md）`)
}
const portContracts = portFiles.map((f) => ({
  name: f.replace(/\.ts$/, ''),
  md: fs.readFileSync(path.join(root, 'foundation/kernel/ports', f.replace(/\.ts$/, '.contract.md')), 'utf8').trim(),
}))
const collectDirContracts = (absDir, label) =>
  dirs(absDir).sort().map((name) => {
    const p = path.join(absDir, name, 'contract.md')
    if (!fs.existsSync(p)) throw new Error(`缺接口契约：${path.relative(root, p)}（${label}/${name} 必须有 contract.md）`)
    return { name, md: fs.readFileSync(p, 'utf8').trim() }
  })
const backendContracts = collectDirContracts(path.join(root, 'foundation/backends'), 'backends')
const deployContracts = collectDirContracts(path.join(root, 'foundation/deploys'), 'deploys')
// 设计层：shell / primitives 的每个方案必须有条款式契约（组件层已有逐件 contract.json，不重复）
const designShellContracts = collectDirContracts(path.join(root, 'foundation/kernel/design/shell'), 'design/shell')
const designPrimitiveContracts = collectDirContracts(path.join(root, 'foundation/kernel/design/primitives'), 'design/primitives')
// 项目模块契约：projects/<项目>/modules/{business,manage}/<模块>/ 有 module.ts 就必须有 contract.md
const moduleContracts = []
for (const proj of dirs(path.join(root, 'projects')).sort()) {
  for (const part of ['business', 'manage']) {
    const partDir = path.join(root, 'projects', proj, 'modules', part)
    for (const mod of dirs(partDir).sort()) {
      if (!fs.existsSync(path.join(partDir, mod, 'module.ts'))) continue
      const p = path.join(partDir, mod, 'contract.md')
      if (!fs.existsSync(p)) throw new Error(`缺模块契约：${path.relative(root, p)}（projects/${proj}/modules/${part}/${mod} 有 module.ts 必须有 contract.md）`)
      moduleContracts.push({ name: `${proj}/${part}/${mod}`, md: fs.readFileSync(p, 'utf8').trim() })
    }
  }
}

const contractSections = [
  '## 内核端口（foundation/kernel/ports）',
  '',
  ...portContracts.flatMap((c) => [c.md, '']),
  '## 后端适配器（foundation/backends）',
  '',
  ...backendContracts.flatMap((c) => [c.md, '']),
  ...['## 部署形态（foundation/deploys）', ''],
  ...deployContracts.flatMap((c) => [c.md, '']),
  '## 设计层（foundation/kernel/design：shell 外壳与 primitives 原语；组件逐件契约见 contract.json 与 registry.json）',
  '',
  ...[...designShellContracts, ...designPrimitiveContracts].flatMap((c) => [c.md, '']),
  '## 项目模块契约（projects/<项目>/modules/<分区>/<模块>）',
  '',
  ...moduleContracts.flatMap((c) => [c.md, '']),
]
const contractDoc = [
  '# 接口契约（条款式，逐缝）',
  '',
  '> ⚙️ 本文件由 foundation/tools/build-docs.mjs 从各缝旁的 contract.md 汇总生成，勿手改。真相源：foundation/kernel/ports、foundation/backends、foundation/deploys 各处 contract.md。任何 AI 会话开工先读本契约——读这一份即拿到全部层间约束、精确限制与"不支持"清单。',
  '',
  ...contractSections,
].join('\n')

// ---- 生成 llms.txt ----
const pkg = readJson(path.join(root, 'package.json'))
const llms = []
llms.push('# Headless Shell')
llms.push('')
llms.push('> ⚙️ 本文件由 foundation/tools/build-docs.mjs 生成，勿手改。资产沉淀与切换系统：六边形架构 + 无头前端 + 端口化数据层；引擎用成熟开源，自己只拥有设计层；多选项并存、可切换、增加而非替换。')
llms.push('')
llms.push('## 唯一真相源（改东西只改对应的一处）')
llms.push('- 规则宪法（为什么+反例+门禁）：规则.md')
llms.push('- AI 入口：AGENTS.md → AGENTS/README.md → 各仓库 AGENTS.md')
llms.push('- 组件长相数据：foundation/kernel/design/components/<组件>/<方案>/contract.json 的 spec 字段（spec.ts 为生成物）')
llms.push('- 组件意图元数据（用途/检索词/限制）：foundation/tools/discovery.seed.json')
llms.push('- 组件注册表索引：foundation/frontends/web/react/ui/registry.json（生成，供检索与画廊）')
llms.push('- 接口契约：每条缝旁的 contract.md（foundation/kernel/ports、foundation/backends、foundation/deploys）；foundation/接口契约.md 与本文件「接口契约」节为生成投影')
llms.push('- 切换开关：shell.config.ts（当前选中值以此文件为准）')
llms.push('')
llms.push('## 地基与项目目录（职责与依赖见 foundation/文档/架构.md）')
llms.push('- `foundation/kernel/`（内核：领域+端口+默认件+组合契约+设计资产） · `foundation/frontends/<形态>/<框架>/`（唯一允许 JSX） · `foundation/backends/<技术>/`（端口实现） · `foundation/deploys/<目标>/`（组合根与打包） · `projects/<项目>/`（交付项目：`project.ts` + `modules/business|manage/<模块>/module.ts` + `shared/{domain,app,ui}/`） · `output/`（产物）')
llms.push('- 真实链路：项目 › 导航分区 › 模块 › 页面；分区由目录 `business/` `manage/` 决定（可以缺一个；声明里不复读分区），加载器 key = `项目:模块:页面`；依赖方向单向：分区 → shared → 地基')
llms.push('- 切换开关：`shell.config.ts`（`apps` 是交付装配清单：每个入口精确声明装哪些项目；开发入口 `dev` 按 `projects/` 目录自动发现，不写进配置）；加一个项目 = 加 `projects/<id>/` 目录即开发可见，要交付再挂进目标入口的 `apps.mount`，其余不动')
llms.push('- 运行模式：一个产品只有一个访问地址；开发 `npm run dev` 直接跑源码（`shell.config.ts` dev 轴：integrated 页面与 API/认证同进程同源，默认端口 5173，不依赖构建；separated 前后端各自独立进程，前端把 /api 转发到后端）；API 与认证是后端普通路由，不是另一扇门；交付 `npm run deploy:build` 后 `node server.js` 一条命令同域提供页面与 API')
llms.push('')
llms.push('## 接口契约（条款式逐缝；开工先通读本节，一份自足）')
llms.push(...contractSections)
llms.push('')
llms.push(`## 组件库（${components.length} 件基层，详见 foundation/frontends/web/react/ui/registry.json）`)
llms.push('先挑后建：新增功能先按用途查 registry（node foundation/tools/find-component.mjs recommend "用途词"），无命中才走 R8 五步新增。')
for (const c of components) {
  llms.push(`- ${c.name}（${c.zh}）[${c.variants.map((v) => v.name).join(',')}] · ${c.category} — ${c.summary}`)
}
llms.push('')
llms.push('## 设计资产与布局选项（扫描目录，当前选中见 shell.config.ts）')
llms.push(`- tokens：${tokens.join(' · ')}`)
llms.push(`- themes：${themes.join(' · ')}`)
llms.push(`- layouts：${layouts.join(' · ')}`)
llms.push(`- foundation/frontends/<框架>：${frontendList.join(' · ')}`)
llms.push(`- foundation/backends/<技术>：${backendList.join(' · ')}`)
llms.push(`- foundation/deploys/<目标>：${deployList.join(' · ')}`)
llms.push('')
llms.push('## 规则宪法（详见 规则.md）')
rules.forEach((r, i) => llms.push(`${i + 1}. ${r}`))
llms.push('')
llms.push('## 命令（以 package.json 为准）')
for (const [name, cmd] of Object.entries(pkg.scripts ?? {})) {
  llms.push(`- \`npm run ${name}\` — \`${cmd}\``)
}
llms.push('')
llms.push('## 门禁（foundation/tools/verify/checks）')
llms.push(gates.join(' · '))
llms.push('')
const llmsText = llms.join('\n')

// ---- 写盘或校验 ----
const targets = [
  { file: path.join(root, 'foundation/frontends/web/react/ui/registry.json'), content: JSON.stringify(registry, null, 2) + '\n' },
  { file: path.join(root, 'llms.txt'), content: llmsText },
  { file: path.join(root, 'foundation/接口契约.md'), content: contractDoc + '\n' },
  { file: path.join(root, 'foundation/文档/门禁清单.md'), content: gatesDoc },
]
const stale = []
for (const t of targets) {
  if (check) {
    const cur = fs.existsSync(t.file) ? fs.readFileSync(t.file, 'utf8') : ''
    if (cur !== t.content) stale.push(path.relative(root, t.file))
  } else {
    fs.writeFileSync(t.file, t.content)
  }
}
if (check) {
  if (stale.length) {
    console.error('✗ 文档投影过期（请跑 node foundation/tools/build-docs.mjs）：\n  ' + stale.join('\n  '))
    process.exit(1)
  }
  console.log('✓ check-docs: registry.json / llms.txt / 接口契约.md 均与真相源同步')
} else {
  console.log(`✓ build-docs: 生成 registry.json（${components.length} 件）、llms.txt 与 接口契约.md（${portContracts.length} 端口 + ${backendContracts.length} 适配器 + ${deployContracts.length} 部署 + ${designShellContracts.length + designPrimitiveContracts.length} 设计层 + ${moduleContracts.length} 模块）`)
}