/** 边界门禁：生产壳互不依赖、项目拥有服务端壳、shell 不读配置、能力声明齐全。 */
import fs from 'node:fs'
import path from 'node:path'
import { projectIdsOnDisk } from '../../project-discovery.mjs'

export const id = 'boundaries'
export const title = '项目/地基/部署边界与能力声明'
export const scopes = ['foundation/deploys', 'projects', 'foundation/frontends/web/react/shell']

function axisOf(rel) {
  if (rel.startsWith('foundation/deploys/')) return 'deploys'
  if (rel.startsWith('projects/')) return 'projects'
  return ''
}

export function run(ctx) {
  // 1. 部署目标互不 import；每个目标都调项目服务端应用壳。
  const deploysRoot = ctx.abs('foundation/deploys')
  const targets = fs.readdirSync(deploysRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  for (const target of targets) {
    const targetRoot = `foundation/deploys/${target}`
    for (const file of ctx.walk(targetRoot, /\.(ts|tsx)$/)) {
      const rel = ctx.rel(file)
      for (const spec of ctx.importsOf(file)) {
        const resolved = ctx.resolveSpecifier(file, spec)
        if (!resolved) continue
        if (axisOf(resolved) !== 'deploys') continue
        const owner = resolved.split('/')[2]
        if (owner && owner !== target) ctx.add(id, rel, null, `部署目标不得互相依赖：${target} → ${owner}`)
      }
    }
  }

  // 2. 服务端项目投影必须在项目侧，不在部署目标里。
  for (const target of targets) {
    const stale = `foundation/deploys/${target}/server/project.generated.ts`
    if (ctx.exists(stale)) ctx.add(id, stale, null, '服务端项目投影必须生成在项目侧')
  }

  // 3. shell 不读 shell.config.ts，不写具体项目 id。
  for (const file of ctx.walk('foundation/frontends/web/react/shell', /\.(ts|tsx)$/)) {
    const rel = ctx.rel(file)
    for (const spec of ctx.importsOf(file)) {
      if (spec.includes('shell.config')) ctx.add(id, rel, null, 'shell 不得读全局配置')
      if (ctx.resolveSpecifier(file, spec)?.startsWith('projects/')) ctx.add(id, rel, null, 'shell 不得直接依赖项目')
    }
    const text = ctx.read(file)
    for (const projectId of projectIdsOnDisk(ctx.root)) {
      if (text.includes(`'${projectId}'`) || text.includes(`"${projectId}"`)) {
        ctx.add(id, rel, null, `shell 不应出现具体项目 id：${projectId}`)
      }
    }
  }

  // 4. 项目之间硬隔离：任何源文件都不得直接 import 另一个项目的实现。
  // 同项目内相对路径不算；跨项目路径即使经过生成物也必须拦下。
  for (const file of ctx.walk('projects', /\.(ts|tsx|mjs|js)$/)) {
    const rel = ctx.rel(file)
    const owner = rel.split('/')[1]
    for (const spec of ctx.importsOf(file)) {
      const resolved = ctx.resolveSpecifier(file, spec)
      if (!resolved?.startsWith('projects/')) continue
      const target = resolved.split('/')[1]
      if (target && target !== owner) {
        ctx.add(id, rel, null, `项目之间不得互相依赖：${owner} → ${target}`)
      }
    }
  }

  // 5. 地基不得反向依赖任何项目实现；项目符号只能经生成物进入地基壳/前端组合根。
  for (const scope of ['foundation/kernel', 'foundation/backends', 'foundation/frontends/web/react/shell', 'foundation/deploys']) {
    for (const file of ctx.walk(scope, /\.(ts|tsx|mjs|js)$/)) {
      const rel = ctx.rel(file)
      for (const spec of ctx.importsOf(file)) {
        const resolved = ctx.resolveSpecifier(file, spec)
        // 唯一例外：生成物投影桥。手写地基源码不得点名项目。
        if (resolved?.startsWith('projects/') && !rel.endsWith('.generated.ts')) {
          ctx.add(id, rel, null, `地基不得直接依赖项目实现：${rel} → ${resolved}`)
        }
      }
    }
  }

  // 6. 全局服务端应用壳能力声明：项目清单显式声明 appShell: true，不靠 defaultProject 猜。
  const projects = projectIdsOnDisk(ctx.root)
  const appShellProjects = projects.filter((projectId) =>
    /\bappShell\s*:\s*true\b/.test(ctx.read(`projects/${projectId}/project.ts`)))
  if (appShellProjects.length > 1) {
    ctx.add(id, null, null, `全局服务端应用壳（appShell）只能由一个项目声明：${appShellProjects.join('、')}`)
  }
  const serverTargets = targets.filter((target) => ctx.exists(`foundation/deploys/${target}/server/api.ts`))
  if (serverTargets.length > 0 && appShellProjects.length === 0) {
    ctx.add(id, null, null, '存在服务端部署目标，但没有项目声明 appShell（全局服务端应用壳）')
  }
  for (const target of serverTargets) {
    const generated = `foundation/deploys/${target}/server/server.generated.ts`
    if (!ctx.exists(generated)) {
      ctx.add(id, null, null, `部署目标 ${target} 缺少服务端应用壳投影：${generated}`)
      continue
    }
    const text = ctx.read(generated)
    for (const appShell of appShellProjects) {
      if (!text.includes(`projects/${appShell}/shared/app/generated/server.generated.ts`)) {
        ctx.add(id, generated, null, `服务端应用壳投影必须来自声明 appShell 的项目 ${appShell}，不得按 defaultProject 生成`)
      }
    }
  }

  // 7. 能力声明：每个项目至少有一个 deploy profile，required/provided 都是非空数组。
  for (const projectId of projectIdsOnDisk(ctx.root)) {
    const dir = `projects/${projectId}/deploy`
    const files = ctx.exists(dir) ? fs.readdirSync(ctx.abs(dir)).filter((f) => f.endsWith('.ts')) : []
    if (files.length === 0) {
      ctx.add(id, dir, null, `项目 ${projectId} 缺少 deploy profile`)
      continue
    }
    for (const file of files) {
      const rel = `${dir}/${file}`
      const text = ctx.read(rel)
      if (!/required\s*:\s*\[/.test(text)) ctx.add(id, rel, null, 'deploy profile 缺少 required 能力')
      if (!/provided\s*:\s*\[/.test(text)) ctx.add(id, rel, null, 'deploy profile 缺少 provided 能力')
    }
  }
}
