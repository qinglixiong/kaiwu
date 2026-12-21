/**
 * modules：项目/模块声明、无 host 特权、页面加载器、页面模板、导航不变量、资产护照、组件/图纸/绑定覆盖、
 * 导航分区与共享层的依赖方向。
 * 布局口径：projects/<项目>/project.ts + modules/{business,manage}/<模块>/module.ts + shared/{domain,app,ui}/；
 * 导航分区由目录决定（可以缺一个），id 必须等于目录名，导航结构为 项目 › 导航分区 › 模块 › 页面。
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildAppNav, validateModules, validatePlacements } from '../../../kernel/domain/module.ts'
import { validateVisibleNav } from '../../../kernel/domain/nav.ts'
import { discoverModules, mountedPlacements, MODULE_SECTIONS } from '../../module-discovery.mjs'
import {
  ASSET_LAYERS,
  ASSET_PROVENANCE,
  ASSET_STATUSES,
  ASSET_VISUAL_LAYERS,
  HAND_WRITTEN_PAGINATION,
  PAGE_TEMPLATE_RE,
} from '../policy.mjs'
import config from '../../../../shell.config.ts'

export const id = 'modules'
export const title = '项目/模块声明、加载器、导航、护照、组件覆盖'
export const scopes = ['projects', 'foundation/frontends/web/react/entry', 'foundation/frontends/web/react/shell', 'foundation/kernel/design/passports']

const MODULE_TS_RE = /^projects\/([^/]+)\/modules\/(business|manage)\/([^/]+)\/module\.ts$/
const PAGE_FILE_RE = /^projects\/([^/]+)\/modules\/(business|manage)\/([^/]+)\/pages\/([^/]+)\/(page\.ts|view\.tsx)$/

function dirNames(ctx, dir) {
  if (!ctx.exists(dir)) return []
  return fs.readdirSync(ctx.abs(dir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

/**
 * 落位单源：生成器、测试、门禁共用 module-discovery.mjs。
 * 目录不合规（缺 module.ts / page.ts / view.tsx、手写 pages 或 id）由发现器直接报错，门禁原样上报。
 */
async function loadPlacements(ctx) {
  let discovered
  try {
    discovered = await discoverModules(ctx.root)
  } catch (error) {
    ctx.add(id, null, null, `目录发现失败：${error.message}`)
    return []
  }
  for (const projectId of dirNames(ctx, 'projects')) {
    if (!ctx.exists(`projects/${projectId}/project.ts`)) {
      ctx.add(id, null, null, `projects/${projectId} 缺 project.ts（项目唯一入口）`)
    }
  }
  return discovered.map((item) => {
    const file = item.files.module
    for (const spec of ctx.importsOf(ctx.abs(file))) {
      if (spec === 'react' || spec.startsWith('react/')) ctx.add(id, file, null, 'module.ts 顶层 import React（声明层零框架）')
      if (spec.endsWith('.tsx')) ctx.add(id, file, null, `module.ts 顶层 import TSX：${spec}`)
    }
    for (const page of item.files.pages) {
      for (const spec of ctx.importsOf(ctx.abs(page.decl))) {
        if (spec === 'react' || spec.startsWith('react/')) ctx.add(id, page.decl, null, 'page.ts 顶层 import React（声明层零框架）')
        if (spec.endsWith('.tsx')) ctx.add(id, page.decl, null, `page.ts 顶层 import TSX：${spec}`)
      }
    }
    return { project: item.project, section: item.section, module: item.module, file, files: item.files }
  })
}

/** 目录即结构：module.ts 定义模块，pages/<id>/page.ts 定义页面，pages/<id>/view.tsx 是组件。views.ts 不再存在。 */
function checkLayout(ctx) {
  for (const file of ctx.walk('projects', /^module\.ts$/)) {
    const rel = ctx.rel(file)
    if (!MODULE_TS_RE.test(rel)) ctx.add(id, rel, null, '模块必须住在 projects/<项目>/modules/{business,manage}/<模块>/module.ts')
  }
  for (const file of ctx.walk('projects', /^(page\.ts|view\.tsx)$/)) {
    const rel = ctx.rel(file)
    if (!PAGE_FILE_RE.test(rel)) {
      ctx.add(id, rel, null, '页面文件必须住在 modules/{business,manage}/<模块>/pages/<页面id>/ 下')
    }
  }
  for (const file of ctx.walk('projects', /^views\.ts$/)) {
    ctx.add(id, ctx.rel(file), null, 'views.ts 已废弃：页面由 pages/<id>/page.ts + view.tsx 声明')
  }
}

function checkNoHostPrivilege(ctx) {
  // 所有模块一律平等：没有主业务特权，也没有中央 host 登记文件。
  if (ctx.exists('foundation/frontends/web/react/entry/host.ts')) {
    ctx.add(id, 'foundation/frontends/web/react/entry/host.ts', null, 'host 登记文件已废弃，模块一律自动发现')
  }
}

/** 项目之间互不引用：一个项目不得 import 另一个项目。 */
function checkCrossProject(ctx) {
  for (const file of ctx.walk('projects', /\.(ts|tsx)$/)) {
    const rel = ctx.rel(file)
    const owner = rel.split('/')[1]
    for (const spec of ctx.importsOf(file)) {
      const resolved = ctx.resolveSpecifier(file, spec)
      if (!resolved?.startsWith('projects/')) continue
      const target = resolved.split('/')[1]
      if (target && target !== owner) ctx.add(id, rel, null, `项目之间不得互相引用：${owner} → ${resolved}`)
    }
  }
}

/**
 * 入口轴：每个交付入口至少挂到真实模块；挂载的项目真实存在（projects/<id>/project.ts）、分区名合法；
 * 每个入口自己的导航（项目 › 分区 › 模块）必须成立。开发入口 dev 由目录发现生成，不在 apps 里。
 */
function checkApps(ctx, placements) {
  for (const [appId, entry] of Object.entries(config.apps ?? {})) {
    const mounted = mountedPlacements(placements, entry)
    if (mounted.length === 0) {
      ctx.add(id, null, null, `入口 ${appId} 没有挂到任何模块`)
      continue
    }
    for (const mount of entry.mount ?? []) {
      if (!ctx.exists(`projects/${mount.project}/project.ts`)) {
        ctx.add(id, null, null, `入口 ${appId} 挂载的项目 ${mount.project} 不存在（缺 projects/${mount.project}/project.ts）`)
      }
      for (const section of mount.sections ?? []) {
        if (!MODULE_SECTIONS.includes(section)) ctx.add(id, null, null, `入口 ${appId} 挂载的分区非法：${section}`)
      }
    }
    const nav = buildAppNav(mounted.map(({ project, section, module }) => ({ project, section, module })))
    for (const error of validateVisibleNav(nav)) ctx.add(id, null, null, `入口 ${appId} 导航：${error}`)
  }
}

function readLoaders(ctx, appId) {
  // 生成物按剖面分目录（dev / 各交付入口）；读哪个剖面由 config.app 决定，不写死。
  const file = `foundation/frontends/web/react/generated/${appId}/module-loaders.generated.ts`
  if (!ctx.exists(file)) return { entries: [], keys: new Set(), file }
  const text = ctx.read(file)
  // 生成物条目：'项目:模块:页面': () => import('<相对路径>/pages/<id>/view.tsx')
  const entries = [...text.matchAll(/['"]([\w-]+:[\w-]+:[\w-]+)['"]\s*:\s*\(\)\s*=>\s*import\(['"]([^'"]+)['"]\)/g)]
    .map((match) => ({ key: match[1], view: match[2] }))
  return { entries, keys: new Set(entries.map((entry) => entry.key)), file }
}

function checkLoaders(ctx, placements, loaders) {
  const { entries, keys, file } = loaders
  if (keys.size === 0) ctx.add(id, file, null, '没有任何加载器登记')
  const byKey = new Map(placements.map((item) => [`${item.project.id}:${item.module.id}`, item]))

  // 页面身份来自目录：加载器 key 与 view.tsx 路径都必须由发现器给出的 files 对上。
  for (const item of placements) {
    for (const page of item.files.pages) {
      const key = `${item.project.id}:${item.module.id}:${page.id}`
      if (!keys.has(key)) ctx.add(id, file, null, `页面 ${key} 没有加载器`)
    }
  }
  for (const entry of entries) {
    const [projectId, moduleId, pageId] = entry.key.split(':')
    const item = byKey.get(`${projectId}:${moduleId}`)
    if (!item) { ctx.add(id, file, null, `加载器 ${entry.key} 指向不存在的模块`); continue }
    const expected = item.files.pages.find((page) => page.id === pageId)?.view
    if (!expected) { ctx.add(id, file, null, `加载器 ${entry.key} 指向不存在的页面`); continue }
    if (!entry.view.endsWith(`/${expected}`)) {
      ctx.add(id, file, null, `加载器 ${entry.key} 应指向 ${expected}，实际 ${entry.view}`)
    }
  }

  // 页面模板：从每个页面的 view.tsx 出发，沿模块内相对导入找页面模板，替代文件名启发式。
  const byModule = new Map()
  for (const item of placements) {
    const moduleKey = `${item.project.id}:${item.module.id}`
    const files = item.files.pages.map((page) => ctx.abs(page.view))
    byModule.set(moduleKey, [...(byModule.get(moduleKey) ?? []), ...files])
  }
  for (const [moduleKey, files] of byModule) {
    const item = byKey.get(moduleKey)
    if (!item || !item.module.pages.some((page) => !page.hidden)) continue
    const seen = new Set()
    const queue = [...files]
    let found = false
    while (queue.length && !found) {
      const current = queue.pop()
      if (seen.has(current) || !fs.existsSync(current)) continue
      seen.add(current)
      if (PAGE_TEMPLATE_RE.test(ctx.read(current))) { found = true; break }
      for (const spec of ctx.importsOf(current)) {
        if (!spec.startsWith('.')) continue
        const resolved = path.resolve(path.dirname(current), spec)
        const rel = ctx.rel(resolved)
        if (
          rel.startsWith('projects/') ||
          rel.startsWith('foundation/frontends/web/react/ui/') ||
          rel.startsWith('foundation/frontends/web/react/demo/')
        ) queue.push(resolved)
      }
    }
    if (!found) ctx.add(id, file, null, `模块 ${moduleKey} 的页面没有使用页面模板（PageShell/ListPage/FormPage/ManagedTable）`)
  }

  for (const current of ctx.walk('projects', /\.tsx$/)) {
    const rel = ctx.rel(current)
    const text = ctx.read(current)
    for (const pattern of HAND_WRITTEN_PAGINATION) {
      if (pattern.test(text)) {
        ctx.add(id, rel, null, '页面手写分页或直连 Pagination（应走 ManagedTable）')
        break
      }
    }
  }
}

function checkPassports(ctx) {
  const dir = 'foundation/kernel/design/passports'
  if (!ctx.exists(dir)) {
    ctx.add(id, null, null, '缺少 kernel/design/passports/')
    return
  }
  for (const file of ctx.walk(dir, /\.passport\.json$/)) {
    const rel = ctx.rel(file)
    let passport
    try { passport = JSON.parse(ctx.read(file)) } catch (error) { ctx.add(id, rel, null, `护照 JSON 解析失败：${error.message}`); continue }
    for (const key of ['id', 'name', 'layer', 'version', 'status', 'owner', 'provenance', 'contract', 'tokens', 'tests', 'docs']) {
      if (!(key in passport)) ctx.add(id, rel, null, `缺少 ${key}`)
    }
    if (!ASSET_LAYERS.has(passport.layer)) ctx.add(id, rel, null, `layer 非法 ${passport.layer}`)
    if (!ASSET_STATUSES.has(passport.status)) ctx.add(id, rel, null, `status 非法 ${passport.status}`)
    if (!passport.provenance || !ASSET_PROVENANCE.has(passport.provenance.mode)) ctx.add(id, rel, null, 'provenance.mode 非法')
    if (!passport.provenance?.license) ctx.add(id, rel, null, '缺少许可证')
    if (passport.provenance?.mode === 'code-import' && !passport.provenance?.licenseUrl) ctx.add(id, rel, null, 'code-import 必须带 licenseUrl')
    if (!Array.isArray(passport.tokens) || passport.tokens.length === 0) ctx.add(id, rel, null, 'tokens 不能为空')
    if (!Array.isArray(passport.tests) || passport.tests.length === 0) ctx.add(id, rel, null, 'tests 不能为空')
    if (!Array.isArray(passport.docs) || passport.docs.length === 0) ctx.add(id, rel, null, 'docs 不能为空')
    if (passport.status === 'certified' && passport.tests.length < 2) ctx.add(id, rel, null, 'certified 至少 2 个测试')
    if (passport.status === 'certified' && ASSET_VISUAL_LAYERS.has(passport.layer) && !passport.behavior?.a11y) ctx.add(id, rel, null, 'certified 可视资产必须声明 a11y')
    if (passport.contract && !ctx.exists(passport.contract)) ctx.add(id, rel, null, `contract 不存在 ${passport.contract}`)
  }
}

function checkComponentCoverage(ctx) {
  const specsRoot = ctx.abs('foundation/kernel/design/components')
  const variants = []
  for (const component of fs.readdirSync(specsRoot, { withFileTypes: true })) {
    if (!component.isDirectory() || component.name === 'primitives' || component.name === 'shell') continue
    for (const variant of fs.readdirSync(path.join(specsRoot, component.name), { withFileTypes: true })) {
      if (!variant.isDirectory()) continue
      const specFile = path.join(specsRoot, component.name, variant.name, 'spec.ts')
      if (!fs.existsSync(specFile)) continue
      variants.push(`${component.name}/${variant.name}`)
      const contractFile = path.join(specsRoot, component.name, variant.name, 'contract.json')
      if (!fs.existsSync(contractFile)) ctx.add(id, null, null, `缺 contract.json：${component.name}/${variant.name}`)
      else {
        const contract = JSON.parse(fs.readFileSync(contractFile, 'utf8'))
        if (contract.spec === undefined) ctx.add(id, null, null, `contract.json 缺 spec：${component.name}/${variant.name}`)
      }
    }
  }

  const specsFile = 'foundation/frontends/web/react/ui/specs.ts'
  if (!ctx.exists(specsFile)) ctx.add(id, null, null, '缺少 frontends/web/react/ui/specs.ts')
  else {
    const imported = new Set([...ctx.read(specsFile).matchAll(/design\/components\/([^/]+)\/([^/]+)\/spec\.ts/g)].map((match) => `${match[1]}/${match[2]}`))
    for (const variant of variants) if (!imported.has(variant)) ctx.add(id, specsFile, null, `specs.ts 未注册长相：${variant}`)
    for (const variant of imported) if (!variants.includes(variant)) ctx.add(id, specsFile, null, `specs.ts 注册了不存在的长相：${variant}`)
  }

  const componentsDir = ctx.abs('foundation/frontends/web/react/ui/components')
  const componentFiles = fs.readdirSync(componentsDir).filter((file) => file.endsWith('.tsx')).map((file) => file.replace(/\.tsx$/, '').toLowerCase())
  const specComponents = [...new Set(variants.map((variant) => variant.split('/')[0]))]
  for (const component of componentFiles) if (!specComponents.includes(component)) ctx.add(id, null, null, `组件缺图纸：${component}`)
  for (const component of specComponents) if (!componentFiles.includes(component)) ctx.add(id, null, null, `图纸缺组件：${component}`)

  const registryFile = 'foundation/frontends/web/react/ui/registry.json'
  if (!ctx.exists(registryFile)) ctx.add(id, null, null, '缺少生成投影：frontends/web/react/ui/registry.json')
  else {
    const registry = JSON.parse(ctx.read(registryFile))
    const actual = new Set(fs.readdirSync(componentsDir).map((file) => `foundation/frontends/web/react/ui/components/${file}`))
    for (const component of registry.components ?? []) {
      if (component.binding && !actual.has(component.binding)) ctx.add(id, null, null, `registry binding 不存在或大小写不符：${component.name} -> ${component.binding}`)
    }
  }
}

function checkNav(ctx, placements) {
  const visible = placements.filter((item) => item.module.pages.some((page) => !page.hidden))
  const nav = buildAppNav(visible.map(({ project, section, module }) => ({ project, section, module })))
  for (const error of validateVisibleNav(nav)) ctx.add(id, null, null, `导航：${error}`)

  // 有几个分区就几栏：分区可以缺，但出现的一定是 business / manage，顺序业务在前、管理沉底。
  const sections = [...new Set(visible.map((item) => item.section))]
  const expectedSections = ['business', 'manage'].filter((section) => sections.includes(section))
  if (nav.length !== expectedSections.length) {
    ctx.add(id, null, null, `导航应有 ${expectedSections.length} 个分区（${expectedSections.join(' / ') || '无'}），实际 ${nav.length} 个`)
  }
  if (JSON.stringify(nav.map((section) => section.id)) !== JSON.stringify(expectedSections)) {
    ctx.add(id, null, null, `分区顺序必须是业务在前、管理沉底：实际 ${nav.map((section) => section.id).join(' / ') || '无'}`)
  }
  const titles = { business: '业务', manage: '后台管理' }
  for (const section of nav) {
    if (!expectedSections.includes(section.id)) ctx.add(id, null, null, `分区 ${section.id} 没有任何模块（不补空栏）`)
    // 只有一个分区时不显示分区标题，两个分区齐全才带标签
    const expectedTitle = nav.length > 1 ? titles[section.id] : undefined
    if (section.title !== expectedTitle) {
      ctx.add(id, null, null, `${section.id} 分区标题应为 ${expectedTitle ?? '无'}（实际 ${section.title ?? '无'}）`)
    }
  }

  // 单项目：项目这一层不占行，一级项 = 模块；多项目：一级项 = 项目分组，模块在其下。
  const nested = new Set(visible.map((item) => item.project.id)).size > 1
  const nodeId = (item) => (nested ? `${item.project.id}:${item.module.id}` : item.module.id)
  const levelNodes = (section) => {
    if (!section) return []
    return nested ? section.nodes.flatMap((node) => node.children) : section.nodes
  }

  for (const item of visible) {
    const section = nav.find((entry) => entry.id === item.section)
    if (section && !levelNodes(section).some((node) => node.id === nodeId(item))) {
      ctx.add(id, null, null, `模块 ${item.project.id}/${item.module.id} 未出现在 ${item.section} 分区`)
    }
  }
  for (const section of nav) {
    for (const node of levelNodes(section)) {
      if (!visible.some((item) => nodeId(item) === node.id)) ctx.add(id, null, null, `一级项 ${node.id} 没有对应模块`)
    }
  }

  const paths = new Set()
  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.path) {
        if (paths.has(node.path)) ctx.add(id, null, null, `导航路径重复：${node.path}`)
        paths.add(node.path)
      }
      walk(node.children)
    }
  }
  for (const section of nav) walk(section.nodes)

  const keyOf = (node) => {
    const [projectId, moduleId] = nested ? node.id.split(':') : [visible[0]?.project.id, node.id]
    const item = visible.find((entry) => entry.project.id === projectId && entry.module.id === moduleId)
    return { order: item?.module.order ?? 0, id: node.id }
  }
  for (const section of nav) {
    const groups = nested ? section.nodes.map((node) => node.children) : [section.nodes]
    for (const nodes of groups) {
      const actual = nodes.map(keyOf)
      const expected = [...actual].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        ctx.add(id, null, null, `${section.title ?? section.id} 面一级未按 order/id 排序`)
      }
    }
  }
}

/**
 * 导航分区与共享层的依赖方向：分区 → shared → 地基，单向。
 * - `projects/<项目>/shared/**` 不得 import 任何一个分区；
 * - `modules/business/**` 与 `modules/manage/**` 之间不得互相 import。
 * 纯类型引用（import type）运行时被擦除，沿用既有口径不算耦合。
 */
function checkSectionBoundaries(ctx) {
  const sharedRe = /^projects\/([^/]+)\/shared\//
  const sectionRe = /^projects\/([^/]+)\/modules\/(business|manage)\//
  for (const file of ctx.walk('projects', /\.(ts|tsx)$/)) {
    const rel = ctx.rel(file)
    const shared = sharedRe.exec(rel)
    const section = sectionRe.exec(rel)
    if (!shared && !section) continue
    for (const spec of ctx.importsOf(file)) {
      const resolved = ctx.resolveSpecifier(file, spec)
      const target = resolved ? sectionRe.exec(resolved) : null
      if (!target) continue
      if (shared) {
        ctx.add(id, rel, null, `shared/ 不得引用任何分区：${shared[1]}/shared → ${resolved}`)
      } else if (target[1] === section[1] && target[2] !== section[2]) {
        ctx.add(id, rel, null, `两个分区之间不得互相引用：${section[2]} → ${resolved}`)
      }
    }
  }
}

export async function run(ctx) {
  const placements = await loadPlacements(ctx)
  checkLayout(ctx)
  for (const error of validateModules(placements.map(({ module }) => module))) ctx.add(id, null, null, error)
  for (const error of validatePlacements(placements)) ctx.add(id, null, null, error)
  checkNoHostPrivilege(ctx)
  checkCrossProject(ctx)
  checkSectionBoundaries(ctx)
  checkApps(ctx, placements)
  // 加载器与导航按「当前生效入口」的挂载裁剪：其他入口的页面由各自的生成物在构建期覆盖。
  const effective = config.apps?.[config.app] ? mountedPlacements(placements, config.apps[config.app]) : placements
  const loaders = readLoaders(ctx, config.app)
  checkLoaders(ctx, effective, loaders)
  checkPassports(ctx)
  checkComponentCoverage(ctx)
  checkNav(ctx, effective)
}
