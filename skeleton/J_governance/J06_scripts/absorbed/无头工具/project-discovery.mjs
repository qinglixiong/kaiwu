#!/usr/bin/env node
/**
 * 项目结构发现（003 发现与装配分离）：
 * - projects/ 下每个合规目录就是一个项目（目录即清单，不建登记表）；
 * - 返回按 project.ts 的 order 排序的合规项目 + 被安静跳过的目录（不加载、不炸）；
 * - 开发态（dev.mjs / build-loaders 的 dev 剖面 / start-project-services）走这里；
 *   交付态不走这里——只按 shell.config.ts 的 apps.mount 精确装配（build-loaders / build-deploy）。
 */
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveDiscoveredProjects } from '../kernel/compose/discovery.ts'

function hasModules(dir) {
  for (const section of ['business', 'manage']) {
    const root = path.join(dir, 'modules', section)
    if (!existsSync(root)) continue
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(path.join(root, entry.name, 'module.ts'))) return true
    }
  }
  return false
}

export async function discoverProjects(root) {
  const projectsRoot = path.join(root, 'projects')
  const dirNames = existsSync(projectsRoot)
    ? readdirSync(projectsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort()
    : []
  const entries = []
  for (const dirName of dirNames) {
    const dir = path.join(projectsRoot, dirName)
    const file = path.join(dir, 'project.ts')
    if (!existsSync(file)) {
      entries.push({ dirName, reason: '缺 project.ts' })
      continue
    }
    try {
      const mod = await import(pathToFileURL(file).href)
      entries.push({ dirName, manifest: mod.project ?? mod.manifest ?? null, hasModules: hasModules(dir) })
    } catch (error) {
      entries.push({ dirName, reason: `project.ts 加载失败：${error?.message ?? error}` })
    }
  }
  return resolveDiscoveredProjects(entries)
}

/** 门禁用同步口径：projects/ 下带 project.ts 的目录名（用于检查地基源码不得点名具体项目）。 */
export function projectIdsOnDisk(root) {
  const projectsRoot = path.join(root, 'projects')
  if (!existsSync(projectsRoot)) return []
  return readdirSync(projectsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(projectsRoot, entry.name, 'project.ts')))
    .map((entry) => entry.name)
    .sort()
}
