#!/usr/bin/env node
/**
 * 模块结构发现（目录即导航）：生成器、门禁、测试共用同一套事实。
 *
 * 约定：
 *   projects/<项目>/modules/<section>/<module>/module.ts      → ModuleDeclaration（id = 目录名）
 *   projects/<项目>/modules/<section>/<module>/pages/<page>/page.ts → ModulePageDeclaration（id = 目录名）
 *   projects/<项目>/modules/<section>/<module>/pages/<page>/view.tsx  → 页面组件（默认导出）
 *
 * 三种实体一一对应目录，没有登记表：加一个 = 建一个目录，删一个 = 删一个目录。
 * 任何缺失/重复/id 不符都在发现期抛错，不给「登记了没实现」或「实现了没登记」的漂移机会。
 */
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const MODULE_SECTIONS = ['business', 'manage']

/** 只读目录名，不 import：用于快速判断存在性。 */
export function moduleDirs(root, projectId, section) {
  const dir = path.join(root, 'projects', projectId, 'modules', section)
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(dir, entry.name, 'module.ts')))
    .map((entry) => entry.name)
    .sort()
}

/** 页面目录：pages/* 下同时有 page.ts 与 view.tsx 才算一个页面。 */
export function pageDirs(root, moduleDir) {
  const dir = path.join(moduleDir, 'pages')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

function fail(message) {
  throw new Error(`[module-discovery] ${message}`)
}

/**
 * 发现全部落位，返回 { project, section, module, files }。
 * module = 完整 ModuleManifest（declaration + pages），files 记录真实路径供生成器/门禁使用。
 */
export async function discoverModules(root) {
  const projectsRoot = path.join(root, 'projects')
  if (!existsSync(projectsRoot)) return []
  const placements = []
  const projectDirs = readdirSync(projectsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(projectsRoot, entry.name, 'project.ts')))
    .map((entry) => entry.name)
    .sort()

  for (const projectId of projectDirs) {
    const projectMod = await import(pathToFileURL(path.join(projectsRoot, projectId, 'project.ts')).href)
    const project = projectMod.project ?? projectMod.manifest
    if (!project) fail(`projects/${projectId}/project.ts 未导出 project`)
    if (project.id !== projectId) fail(`projects/${projectId}/project.ts id=${project.id}，必须等于目录名`)

    for (const section of MODULE_SECTIONS) {
      for (const moduleId of moduleDirs(root, projectId, section)) {
        const moduleDir = path.join(projectsRoot, projectId, 'modules', section, moduleId)
        const moduleRel = `projects/${projectId}/modules/${section}/${moduleId}`
        const modFile = path.join(moduleDir, 'module.ts')
        const loaded = await import(pathToFileURL(modFile).href)
        const declaration = loaded.module ?? loaded.manifest
        if (!declaration) fail(`${moduleRel}/module.ts 未导出 module`)
        if (declaration.id !== moduleId) fail(`${moduleRel}/module.ts id=${declaration.id}，必须等于目录名`)
        if ('pages' in declaration) fail(`${moduleRel}/module.ts 不得手写 pages：页面由 pages/<id>/ 目录声明`)

        const pageIds = pageDirs(root, moduleDir)
        if (pageIds.length === 0) fail(`${moduleRel}/pages/ 下没有页面目录（至少建一个）`)
        const pages = []
        const pageFiles = []
        for (const pageId of pageIds) {
          const pageDir = path.join(moduleDir, 'pages', pageId)
          const pageRel = `${moduleRel}/pages/${pageId}`
          const declFile = path.join(pageDir, 'page.ts')
          const viewRel = `${pageRel}/view.tsx`
          if (!existsSync(declFile)) fail(`${pageRel} 缺 page.ts（页面导航声明）`)
          if (!existsSync(path.join(pageDir, 'view.tsx'))) fail(`${pageRel} 缺 view.tsx（页面组件）`)
          const pageMod = await import(pathToFileURL(declFile).href)
          const page = pageMod.page ?? pageMod.manifest
          if (!page) fail(`${pageRel}/page.ts 未导出 page`)
          if ('id' in page) fail(`${pageRel}/page.ts 不得写 id：id = 目录名 ${pageId}`)
          pages.push({ id: pageId, ...page })
          pageFiles.push({ id: pageId, decl: `${pageRel}/page.ts`, view: viewRel })
        }
        placements.push({
          project,
          section,
          module: { ...declaration, pages },
          files: { module: `${moduleRel}/module.ts`, pages: pageFiles },
        })
      }
    }
  }
  return placements
}

/** 按入口 mount 裁剪（与 build-loaders 的剖面口径一致）。 */
export function mountedPlacements(placements, entry) {
  const sections = ['business', 'manage']
  const allowed = new Set(
    (entry?.mount ?? []).flatMap((mount) => (mount.sections ?? sections).map((section) => `${mount.project}:${section}`)),
  )
  return placements.filter((item) => allowed.has(`${item.project.id}:${item.section}`))
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = path.resolve(import.meta.dirname, '../..')
  const placements = await discoverModules(root)
  console.log(`✓ 目录发现：${placements.length} 个模块，${placements.reduce((sum, item) => sum + item.module.pages.length, 0)} 个页面`)
}
