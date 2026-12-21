#!/usr/bin/env node
/**
 * build-loaders.mjs — 按入口生成所有投影。
 *
 * 一次生成所有 app：每个入口的页面加载器、装配清单、浏览器装配、app model 并存，
 * 切换 VITE_HS_APP 不需要重写同一份文件；项目服务端投影放项目侧。
 *
 * 用法：node foundation/tools/build-loaders.mjs [--check]
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import config from '../../shell.config.ts'
import { DEV_APP_ID, devAppEntry } from '../kernel/compose/discovery.ts'
import { discoverProjects } from './project-discovery.mjs'
import { discoverModules, mountedPlacements } from './module-discovery.mjs'

const root = path.resolve(import.meta.dirname, '../..')
process.chdir(root)
const checkOnly = process.argv.slice(2).includes('--check')
const ALL_SECTIONS = ['business', 'manage']
const discovered = await discoverProjects(root)
const discoveredById = new Map(discovered.projects.map((project) => [project.id, project]))
const allPlacements = await discoverModules(root)

function readGenerated(file) {
  try { return readFileSync(file, 'utf8') } catch {
    console.error(`缺生成物：${path.relative(root, file)}（先跑 node foundation/tools/build-loaders.mjs）`)
    process.exit(1)
  }
}

function emit(file, text) {
  const target = path.join(root, file)
  mkdirSync(path.dirname(target), { recursive: true })
  if (checkOnly) {
    if (readGenerated(target) !== text) {
      console.error(`生成投影过期：${file}（重跑 node foundation/tools/build-loaders.mjs）`)
      process.exit(1)
    }
    return
  }
  // 内容未变不重写：避免无意义的 mtime 变化触发 dev 监听重启 / 依赖优化器重建。
  try { if (readFileSync(target, 'utf8') === text) return } catch { /* 新文件 */ }
  writeFileSync(target, text)
}

function banner(id, kind) {
  return `/**\n * ${kind}（生成物）：由 foundation/tools/build-loaders.mjs 生成，入口「${id}」。\n * 禁手改；改 pages/<id>/page.ts、module.ts 或 shell.config.ts 后重跑生成器。\n */\n\n`
}

function upToRoot(fromDir) {
  const rel = path.relative(fromDir, root)
  return rel.split(path.sep).map(() => '..').join('/')
}

/** 入口挂载的落位：全部来自目录发现，无手写登记。 */
function collectMounted(entry) {
  return mountedPlacements(allPlacements, entry)
}

const uniqueMounted = (items) => [...new Map(items.map((item) => [`${item.project.id}:${item.module.id}`, item])).values()]
const defaultProject = (entry) => entry.mount?.[0]?.project

function shellProfile(appId, entry, mounted) {
  const home = mounted.flatMap((item) => item.module.pages).find((page) => page.path === '/')
  return {
    title: home?.title ?? entry.title,
    uiSpecs: config.design.uiSpecs,
    topActions: entry.shell?.topActions ?? [],
    status: entry.shell?.status ?? [],
    account: entry.shell?.account ?? undefined,
  }
}

async function findProjectDefaultPage(projectId, route) {
  if (!route) return null
  return allPlacements
    .filter((item) => item.project.id === projectId)
    .flatMap((item) => item.module.pages)
    .find((page) => page.path === route) ?? null
}

async function emitApp(appId, entry) {
  const mounted = await collectMounted(entry)
  if (mounted.length === 0) { console.error(`✗ 入口 ${appId} 没有挂到任何模块`); process.exit(1) }
  const outDir = `foundation/frontends/web/react/generated/${appId}`
  const up = upToRoot(path.join(root, outDir))

  // 加载器：页面的 view.tsx 由目录发现，页面 id = 目录名，key 口径不变。
  const loaderEntries = []
  for (const item of mounted) {
    for (const file of item.files.pages) {
      loaderEntries.push(`  '${item.project.id}:${item.module.id}:${file.id}': () => import('${up}/${file.view}'),`)
    }
  }
  emit(`${outDir}/module-loaders.generated.ts`, `${banner(appId, '页面加载器')}type Loader = () => Promise<{ default: unknown }>\n\nexport const MODULE_LOADERS: Record<string, Loader> = {\n${loaderEntries.join('\n')}\n}\n`)

  // 装配清单：module.ts 元数据 + pages/<id>/page.ts 声明，生成物 import 源码后组装。
  // 不用 JSON 内联：resolveTab 是函数，必须保留源码引用；生成物只按目录结构派生，不手写。
  const regImports = []
  const regRows = []
  for (const item of uniqueMounted(mounted)) {
    const pv = `p_${item.project.id}`.replace(/[^\w$]/g, '_')
    const mv = `m_${item.project.id}_${item.module.id}`.replace(/[^\w$]/g, '_')
    const moduleRel = `projects/${item.project.id}/modules/${item.section}/${item.module.id}`
    regImports.push(`import { project as ${pv} } from '${up}/projects/${item.project.id}/project.ts'`)
    regImports.push(`import { module as ${mv} } from '${up}/${moduleRel}/module.ts'`)
    const pageRows = item.files.pages.map((file) => {
      const gv = `pg_${item.project.id}_${item.module.id}_${file.id}`.replace(/[^\w$]/g, '_')
      regImports.push(`import { page as ${gv} } from '${up}/${moduleRel}/pages/${file.id}/page.ts'`)
      return `      { id: '${file.id}', ...${gv} },`
    })
    regRows.push(`  { project: ${pv}, section: '${item.section}', module: { ...${mv}, pages: [\n${pageRows.join('\n')}\n    ] } as ModuleManifest }`)
  }
  emit(`${outDir}/module-registry.generated.ts`, `${banner(appId, '装配清单')}${[...new Set(regImports)].join('\n')}\n\nimport type { ModuleManifest, ModulePlacement } from '${up}/foundation/kernel/domain/module.ts'\n\nexport const placements: ModulePlacement[] = [\n${regRows.join(',\n')},\n]\n`)

  const pids = [...new Set((entry.mount ?? []).map((m) => m.project))]
  const asmRows = []
  const remoteMethods = new Set()
  const cacheReads = {}
  const cacheWrites = {}
  const cacheBypass = new Set()
  for (const pid of pids) {
    const file = `projects/${pid}/shared/app/assembly.ts`
    if (!existsSync(path.join(root, file))) { console.error(`✗ 缺少装配契约：${file}`); process.exit(1) }
    const mod = await import(pathToFileURL(path.join(root, file)).href)
    if (typeof mod.assembleDashboard !== 'function') { console.error(`✗ ${file} 未导出 assembleDashboard`); process.exit(1) }
    const av = `assemble_${pid}`.replace(/[^\w$]/g, '_')
    asmRows.push(`  ${JSON.stringify(pid)}: () => import('${up}/${file}').then((m) => m.assembleDashboard),`)
    // 远端方法清单单源：从各项目 service 聚合 RPC 方法名，杜绝浏览器客户端手抄漂移（无 service 的纯展示项目跳过）
    const svcFile = `projects/${pid}/shared/app/service.ts`
    if (existsSync(path.join(root, svcFile))) {
      const svcMod = await import(pathToFileURL(path.join(root, svcFile)).href)
      for (const m of svcMod.DASHBOARD_RPC_METHODS ?? []) remoteMethods.add(m)
    }
    // 远端读缓存策略：项目声明、生成物汇总；地基只消费通用规则，不认识业务名词。
    const cacheFile = `projects/${pid}/shared/app/cache-policy.ts`
    if (existsSync(path.join(root, cacheFile))) {
      const cacheMod = await import(pathToFileURL(path.join(root, cacheFile)).href)
      const policy = cacheMod.REMOTE_CACHE_POLICY ?? {}
      Object.assign(cacheReads, policy.reads ?? {})
      Object.assign(cacheWrites, policy.writes ?? {})
      for (const m of policy.bypass ?? []) cacheBypass.add(m)
    }
  }
  const fallbackProject = defaultProject(entry)
  if (!fallbackProject) { console.error(`✗ 入口 ${appId} mount 为空`); process.exit(1) }
  emit(`${outDir}/assembly.generated.ts`, `${banner(appId, '浏览器装配')}import type { AssemblyContext } from '${up}/foundation/kernel/ports/assembly.ts'\n\n/** 懒加载各项目装配：remote 形态首屏不加载任何项目服务端代码，仅本地数据形态按需取。 */\nexport const assemblies: Record<string, () => Promise<(deps: AssemblyContext) => unknown>> = {\n${asmRows.join('\n')}\n}\n\nexport const defaultProject = ${JSON.stringify(fallbackProject)}\nexport const REMOTE_METHODS = ${JSON.stringify([...remoteMethods].sort())} as const\nexport const REMOTE_CACHE_POLICY = ${JSON.stringify({
    reads: cacheReads,
    writes: cacheWrites,
    bypass: [...cacheBypass].sort(),
  })} as const\n`)

  const projectProfiles = []
  const seenProjects = new Set()
  for (const item of mounted) {
    if (seenProjects.has(item.project.id)) continue
    seenProjects.add(item.project.id)
    const project = item.project
    const declared = project.defaultRoute
    const fullPage = await findProjectDefaultPage(item.project.id, declared)
    if (!declared || !fullPage) {
      console.error(`✗ 项目 ${item.project.id} 的 defaultRoute 不存在于自己的页面：${declared ?? '(缺)'}`)
      process.exit(1)
    }
    const route = entry.shell?.defaultRoute ?? declared
    // 落点要在该项目本次挂载的全部模块页面里找（一个分区可有多个模块，不能用第一个模块的页面以偏概全）
    const mountedPage = mounted.filter((m) => m.project.id === item.project.id).flatMap((m) => m.module.pages).find((p) => p.path === route)
    const page = mountedPage ?? (route === declared ? fullPage : null)
    if (!page) {
      console.error(`✗ 入口 ${appId} 的落点 ${route} 不在项目 ${item.project.id} 的已挂载页面里`)
      process.exit(1)
    }
    projectProfiles.push({ id: project.id, title: project.title, icon: project.icon, defaultRoute: route, defaultTitle: page.title })
  }
  const defaultRoutes = new Set()
  for (const profile of projectProfiles) {
    if (defaultRoutes.has(profile.defaultRoute)) {
      console.error(`✗ 默认入口路径重复：${profile.defaultRoute}`)
      process.exit(1)
    }
    defaultRoutes.add(profile.defaultRoute)
  }
  const profile = shellProfile(appId, entry, mounted)
  emit(`${outDir}/app-model.generated.ts`, `${banner(appId, '应用模型')}import type { AppModel } from '${up}/foundation/kernel/domain/app-model.ts'\nimport { placements } from './module-registry.generated.ts'\nimport { MODULE_LOADERS } from './module-loaders.generated.ts'\nimport { assemblies, defaultProject, REMOTE_METHODS, REMOTE_CACHE_POLICY } from './assembly.generated.ts'\n\nexport const appModel = {\n  appId: ${JSON.stringify(appId)},\n  title: ${JSON.stringify(profile.title)},\n  uiSpecs: ${JSON.stringify(profile.uiSpecs)},\n  layout: ${JSON.stringify(config.design.layout)},\n  defaultProject,\n  placements,\n  loaders: MODULE_LOADERS,\n  assemblies,\n  remoteMethods: REMOTE_METHODS,\n  remoteCachePolicy: REMOTE_CACHE_POLICY,\n  topActions: ${JSON.stringify(profile.topActions)},\n  status: ${JSON.stringify(profile.status)},\n  account: ${JSON.stringify(profile.account)},\n  projects: ${JSON.stringify(projectProfiles)},\n} satisfies AppModel<typeof placements, typeof MODULE_LOADERS, typeof assemblies>\n`)
  return { appId, pages: loaderEntries.length }
}

async function emitProjectServer(projectId) {
  const contract = {
    assembly: `projects/${projectId}/shared/app/assembly.ts`,
    service: `projects/${projectId}/shared/app/service.ts`,
    auth: `projects/${projectId}/shared/domain/auth.ts`,
    types: `projects/${projectId}/shared/domain/types.ts`,
    actions: `projects/${projectId}/shared/app/actions.ts`,
  }
  for (const [name, file] of Object.entries(contract)) {
    if (!existsSync(path.join(root, file))) { console.error(`✗ 项目 ${projectId} 缺服务端契约（${name}）：${file}`); process.exit(1) }
  }
  const outDir = `projects/${projectId}/shared/app/generated`
  const up = upToRoot(path.join(root, outDir))
  emit(`${outDir}/project.generated.ts`, `${banner(projectId, '服务端项目投影')}export { assembleDashboard } from '${up}/${contract.assembly}'\nexport type { DashboardService } from '${up}/${contract.service}'\nexport { DASHBOARD_RPC_METHODS } from '${up}/${contract.service}'\nexport { isActive, normalizeTokenTtl, remainingMs, SESSION_TTL_MS, type AiToken, type SessionRecord } from '${up}/${contract.auth}'\nexport type { ConfigItem, Project } from '${up}/${contract.types}'\nexport { DASHBOARD_ACTIONS, isTextOut, ActionHttpError } from '${up}/${contract.actions}'\nexport type { NormalizedRequest, ApiResult, ApiCookie, KeyValueStore, SourceFactory } from '${up}/foundation/kernel/ports/server.ts'\n\nexport const serverProjectName = ${JSON.stringify(projectId)}\n`)
  emit(`${outDir}/server.generated.ts`, `${banner(projectId, '服务端应用壳投影')}export { createProjectApi, type ApiDeps } from '../server-api.ts'\nexport * from './project.generated.ts'\n`)

  // 部署壳只 import 同目录生成物；项目点名只留在生成物里。
  const deploysRoot = path.join(root, 'foundation', 'deploys')
  const targets = readdirSync(deploysRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  for (const target of targets) {
    const serverDir = `foundation/deploys/${target}/server`
    if (!existsSync(path.join(root, serverDir, 'api.ts'))) continue
    const targetUp = upToRoot(path.join(root, serverDir))
    emit(`${serverDir}/server.generated.ts`, `${banner(projectId, `${target} 服务端壳投影`)}export * from '${targetUp}/${outDir}/server.generated.ts'\n`)
  }
}

// 发现与装配分离（003）：交付入口只认 shell.config.ts 的 apps；开发入口 dev 按目录发现全量生成。
// 「地基随项目走」：工作区可能只拉了部分项目。dev 剖面永远生成；交付剖面只在其挂载项目全部在场时生成，
// 缺席的剖面明确提示并跳过——不能因为没拉某个项目就让整个开发态起不来。真正构建该交付入口时
// （build-deploy + 指定 app），若项目缺席再严格报错（见 build-deploy.mjs）。
const deliveryApps = Object.entries(config.apps ?? {})
const absentProfiles = []
const presentProfiles = []
for (const [appId, entry] of deliveryApps) {
  const missing = (entry.mount ?? []).filter((mount) => !discoveredById.has(mount.project)).map((mount) => mount.project)
  if (missing.length) absentProfiles.push({ appId, missing })
  else presentProfiles.push({ id: appId, entry })
}
if (discovered.projects.length === 0) {
  console.error('✗ projects/ 下没有合规项目（开发态无从装配）')
  process.exit(1)
}
if (!checkOnly) {
  for (const item of discovered.skipped) console.log(`  · 跳过不合规项目目录 ${item.dirName}（${item.reason}）`)
  for (const { appId, missing } of absentProfiles) {
    console.log(`  · 剖面 ${appId} 未生成：挂载的项目未拉入本工作区（${missing.join('、')}）；dev 剖面不受影响`)
  }
}
const devEntry = devAppEntry(discovered.projects, config.apps?.[config.app]?.shell)
const profiles = [{ id: DEV_APP_ID, entry: devEntry }, ...presentProfiles]

const results = []
for (const { id, entry } of profiles) results.push(await emitApp(id, entry))
// 全局服务端应用壳是工作区唯一的显式能力声明（project.ts appShell: true），
// 不再拿 apps.mount 的第一个项目（defaultProject）当隐式开关。
const appShellProjects = discovered.projects.filter((project) => project.appShell === true)
if (appShellProjects.length > 1) {
  console.error(`✗ 全局服务端应用壳（appShell）只能由一个项目提供：${appShellProjects.map((p) => p.id).join('、')}`)
  process.exit(1)
}
for (const project of appShellProjects) await emitProjectServer(project.id)
await emitProjectApis(profiles)

/** 003：项目 API 投影——按项目清单的 server 声明，为带服务端挂载的部署目标生成项目 API 注册表。
 *  注册表按运行剖面隔离：dev 剖面 = 目录发现全量；交付剖面 = 该入口 apps.mount 精确挂载的项目（不夹带围观项目）。 */
async function emitProjectApis(profiles) {
  const deploysRoot = path.join(root, 'foundation', 'deploys')
  const targets = readdirSync(deploysRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    .filter((target) => existsSync(path.join(root, `foundation/deploys/${target}/server/api.ts`)))
  const apiProjects = new Map()
  for (const { entry } of profiles) {
    for (const mount of entry.mount ?? []) {
      const manifest = discoveredById.get(mount.project)
      const server = manifest?.server
      if (!server) continue
      const mountPath = String(server.mount)
      if (!mountPath.startsWith('/api/')) { console.error(`✗ 项目 ${manifest.id} 的 server.mount 必须以 /api/ 开头：${mountPath}`); process.exit(1) }
      apiProjects.set(manifest.id, { projectId: manifest.id, mount: mountPath, varName: manifest.id.replace(/[^A-Za-z0-9]/g, '_'), server })
    }
  }
  for (const [projectId, info] of apiProjects) {
    for (const target of targets) {
      const serverDir = `foundation/deploys/${target}/server`
      const up = upToRoot(path.join(root, serverDir))
      emit(`${serverDir}/${projectId}.api.generated.ts`, `${banner(projectId, `${target} 项目 API 投影`)}export { ${String(info.server.name)} as createApi } from '${up}/projects/${projectId}/${String(info.server.api)}'\nexport const apiMount = ${JSON.stringify(info.mount)}\nexport const apiProjectId = ${JSON.stringify(projectId)}\n`)
    }
  }
  // 当前剖面：交付构建由 build-deploy 传 VITE_HS_APP；生成/开发默认 dev（结构发现全量），构建后 build-deploy 会恢复
  const requested = process.env.VITE_HS_APP || DEV_APP_ID
  // 「未拉入」与「配置错误」要说人话：剖面在 apps 里但项目没拉下来，构建该入口必须严格失败，
  // 且错误信息要指出缺哪个项目，不能含糊报「未知入口剖面」。
  const absent = absentProfiles.find((item) => item.appId === requested)
  if (absent) {
    console.error(`✗ 入口 ${requested} 无法构建：挂载的项目未拉入本工作区（${absent.missing.join('、')}）。拉入后再构建该入口；dev 剖面不受影响。`)
    process.exit(1)
  }
  const active = profiles.find((profile) => profile.id === requested)
  if (!active) { console.error(`✗ 未知入口剖面：${requested}（可用：${profiles.map((p) => p.id).join('、')}）`); process.exit(1) }
  const activeProjects = new Set((active.entry.mount ?? []).map((mount) => mount.project))
  const entries = [...apiProjects.values()].filter((info) => activeProjects.has(info.projectId))
  for (const target of targets) {
    const serverDir = `foundation/deploys/${target}/server`
    const imports = entries.map((e) =>
      `import { createApi as ${e.varName}_create, apiMount as ${e.varName}_mount, apiProjectId as ${e.varName}_id } from './${e.projectId}.api.generated.ts'`,
    ).join('\n')
    const list = entries.map((e) => `  { projectId: ${e.varName}_id, mount: ${e.varName}_mount, createApi: ${e.varName}_create },`).join('\n')
    emit(`${serverDir}/api-registry.generated.ts`, `${banner(active.id, `${target} 项目 API 注册表`)}import type { ServerApiFactory } from '${upToRoot(path.join(root, serverDir))}/foundation/kernel/ports/server.ts'\n${imports}\n\nexport interface ServerApiEntry { projectId: string; mount: string; createApi: ServerApiFactory }\n\nexport const apiRegistry: ServerApiEntry[] = [\n${list}\n]\n`)
  }
}

if (!checkOnly) console.log(`✓ 投影已生成（剖面：${profiles.map((p) => p.id).join('、')}）：${results.map((r) => `${r.appId}(${r.pages})`).join('、')}`)

