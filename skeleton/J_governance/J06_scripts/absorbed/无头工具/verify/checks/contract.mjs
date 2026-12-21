/**
 * contract：地基引用契约的守护。
 * 1) 契约合法：surface 非空且指向真实目录，publicSurface 的键必须归属某个别名、值必须指向真实文件；
 * 2) tsconfig.paths 与 vite.alias 与契约一致——粗别名逐条比对，公开名字要求 Vite 从契约动态生成；
 * 3) projects 只能用 publicSurface 登记过的逻辑名，不得用裸相对路径、不得用未登记的子路径（零豁免）；
 * 4) Node 解析闭环：loader 优先解析 publicSurface，跑 node 的 script 必须带 loader，
 *    loader 必须自注入 NODE_OPTIONS（否则 spawnSync 子进程断链）。
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { discoverProjects } from '../../project-discovery.mjs'

export const id = 'contract'
export const title = '地基引用契约：公开名白名单、三处解析一致、跨层裸路径、Node 闭环'
export const scopes = ['foundation', 'projects']

const CONTRACT = 'foundation/contract.json'
const TSCONFIG = 'tsconfig.json'
const ALIAS_MODULE = 'foundation/tools/build-alias.mjs'
// 四个构建配置共用 alias.mjs：浏览器、full-server、edge、hotbox 都必须接上，漏一个服务端就断链。
const VITE_CONFIGS = [
  'foundation/deploys/static/build/vite.config.ts',
  'foundation/deploys/full-server/build/vite.server.config.ts',
  'foundation/deploys/edge/build/vite.server.config.ts',
  'foundation/deploys/hotbox/build/vite.cloud.config.ts',
]
const PACKAGE = 'package.json'
const NODE_ALIAS = 'foundation/tools/node-alias.mjs'
const LOADER_FLAG = '--import ./foundation/tools/node-alias.mjs'
const CROSS_LAYER = /(?:^|\/)foundation\//

function tsconfigPaths(text) {
  const parsed = ts.parseConfigFileTextToJson(TSCONFIG, text)
  const paths = parsed.config?.compilerOptions?.paths ?? {}
  const out = new Map()
  for (const [key, values] of Object.entries(paths)) {
    const alias = key.replace(/\/\*$/, '')
    if (Array.isArray(values) && values.length) out.set(alias, values[0])
  }
  return out
}

/** 从相对 import 解析出的仓库相对路径；只关心是否够到了 foundation/。 */
function resolvesAcross(file, spec, root) {
  if (!spec.startsWith('.')) return false
  const target = path.resolve(path.dirname(path.join(root, file)), spec)
  const rel = path.relative(root, target).split(path.sep).join('/')
  return CROSS_LAYER.test(rel) || rel.startsWith('foundation/')
}

export async function run(ctx) {
  // 发现失败必须可见：坏项目目录不能再静默跳过（多项目下会悄悄漏装）。
  const discovery = await discoverProjects(ctx.root)
  for (const item of discovery.skipped ?? []) {
    ctx.add(id, `projects/${item.dirName}`, null, `项目发现失败（不得静默跳过）：${item.reason}`)
  }

  if (!ctx.exists(CONTRACT)) {
    ctx.add(id, CONTRACT, null, '缺地基契约文件')
    return
  }

  let contract
  try {
    contract = JSON.parse(ctx.read(CONTRACT))
  } catch (error) {
    ctx.add(id, CONTRACT, null, `契约 JSON 解析失败：${error?.message ?? error}`)
    return
  }
  // 「地基随项目走」模式下不做版本锁定：契约里不声明版本，只声明稳定别名。
  // 无消费者的版本字段已删除；这里不再校验.version/apiVersion，避免死契约复活。
  const surfaceEntries = Object.entries(contract.surface ?? {})
  if (surfaceEntries.length === 0) ctx.add(id, CONTRACT, null, 'surface 不能为空（项目没有可用别名）')

  // 契约 surface 指向的目录必须真实存在。
  for (const [alias, target] of surfaceEntries) {
    if (!ctx.exists(target)) ctx.add(id, CONTRACT, null, `surface ${alias} 指向不存在的目录：${target}`)
  }

  // 别名三处定义（契约 / tsconfig / 构建共享模块）必须一致。
  // Vite 配置不手抄别名，而是 import 共享模块——门禁直接读该模块的实际导出，比文本正则可靠。
  const norm = (s) => String(s ?? '').replace(/^\.\//, '').replace(/\/\*$/, '').replace(/\/$/, '')
  const tsPaths = tsconfigPaths(ctx.read(TSCONFIG))
  let buildAliases = null
  if (!ctx.exists(ALIAS_MODULE)) {
    ctx.add(id, ALIAS_MODULE, null, '缺共享别名模块：所有 Vite/Rollup 构建必须从契约解析别名')
  } else {
    const mod = await import(new URL('../../build-alias.mjs', import.meta.url).href)
    buildAliases = mod.alias
    const moduleText = ctx.read(ALIAS_MODULE)
    if (!moduleText.includes('contract.publicSurface') || !moduleText.includes('contract.surface')) {
      ctx.add(id, ALIAS_MODULE, null, '共享别名模块必须从 contract.json 的 publicSurface + surface 派生')
    }
  }
  for (const [alias, target] of surfaceEntries) {
    if (norm(tsPaths.get(alias)) !== norm(target)) {
      ctx.add(id, TSCONFIG, null, `契约 ${alias} → ${target}，但 tsconfig.paths 是 ${tsPaths.get(alias) ?? '缺失'}`)
    }
    if (buildAliases && norm(buildAliases[alias]) !== norm(ctx.abs(target))) {
      ctx.add(id, ALIAS_MODULE, null, `契约 ${alias} → ${target}，但构建别名解析为 ${buildAliases[alias] ?? '缺失'}`)
    }
  }
  // 四个构建配置都必须接上共享模块；漏一个（尤其服务端）就会在打包阶段断链，
  // 而静态门禁与 tsc 都发现不了——只有真实打包才暴露。
  for (const config of VITE_CONFIGS) {
    if (!ctx.exists(config)) {
      ctx.add(id, config, null, '缺构建配置')
      continue
    }
    const text = ctx.read(config)
    if (!text.includes('tools/build-alias.mjs') || !text.includes('alias')) {
      ctx.add(id, config, null, '构建配置必须 import 共享别名模块（resolve.alias = alias）')
    }
  }

  // 公开名白名单：契约的 publicSurface 是项目可引用的全部地基名字。
  // 键是逻辑名（不代表物理路径），值是当前物理位置；地基挪文件只改值，项目源码零改动。
  const publicEntries = Object.entries(contract.publicSurface ?? {})
  if (!publicEntries.length) ctx.add(id, CONTRACT, null, 'publicSurface 不能为空（项目没有可引用的公开名字）')
  const dynamicNames = new Set(Object.keys(contract.dynamicSurface ?? {}))
  const surfacePrefixes = surfaceEntries.map(([alias]) => alias)
  const publicNames = new Set(publicEntries.map(([name]) => name))
  for (const [name, target] of publicEntries) {
    if (!surfacePrefixes.some((prefix) => name.startsWith(`${prefix}/`))) {
      ctx.add(id, CONTRACT, null, `公开名 ${name} 不属于任何 surface 别名（${surfacePrefixes.join('、')}）`)
    }
    if (!ctx.exists(target)) ctx.add(id, CONTRACT, null, `公开名 ${name} 指向不存在的文件：${target}`)
    if (norm(tsPaths.get(name)) !== norm(target)) {
      ctx.add(id, TSCONFIG, null, `公开名 ${name} → ${target}，但 tsconfig.paths 是 ${tsPaths.get(name) ?? '缺失'}`)
    }
    if (buildAliases && norm(buildAliases[name]) !== norm(ctx.abs(target))) {
      ctx.add(id, ALIAS_MODULE, null, `公开名 ${name} → ${target}，但构建别名解析为 ${buildAliases[name] ?? '缺失'}`)
    }
  }
  const loaderText = ctx.exists(NODE_ALIAS) ? ctx.read(NODE_ALIAS) : ''
  if (!loaderText.includes('publicSurface?.[specifier]')) {
    ctx.add(id, NODE_ALIAS, null, 'Node loader 必须优先按 publicSurface 精确解析（否则白名单被粗前缀绕过）')
  }

  // 零豁免硬约束：相对路径够地基、或未登记的别名子路径，一律红。
  for (const file of ctx.walk('projects', /\.(ts|tsx)$/)) {
    const rel = ctx.rel(file)
    if (rel.endsWith('.generated.ts')) continue
    for (const spec of ctx.allImportsOf(file)) {
      if (resolvesAcross(rel, spec, ctx.root)) {
        ctx.add(id, rel, null, `项目不得用相对路径够地基，改用契约公开名 → "${spec}"`)
      }
      if (!spec.startsWith('@') || spec.startsWith('@projects/')) continue
      const owned = surfacePrefixes.some((prefix) => spec === prefix || spec.startsWith(`${prefix}/`))
      if (!owned) continue // 第三方 scope 包（如 @playwright/test）不归地基契约管
      if (publicNames.has(spec) || dynamicNames.has(spec)) continue
      ctx.add(id, rel, null, `项目引用了未登记的地基名字 → "${spec}"（在 contract.json 的 publicSurface 登记后才能用）`)
    }
  }

  // Node 解析闭环自检。
  checkNodeResolution(ctx)
}

/**
 * Node 解析闭环：别名要在 TS/Vite/Node 三处都生效。
 * - loader 文件必须存在；
 * - loader 必须自注入 NODE_OPTIONS（否则 spawnSync 子进程断链）；
 * - 所有跑 node 的 npm script 必须带 --import loader（否则新脚本漏接）。
 */
function checkNodeResolution(ctx) {
  if (!ctx.exists(NODE_ALIAS)) {
    ctx.add(id, NODE_ALIAS, null, '缺 Node 别名 loader（--import 预加载入口）')
    return
  }
  const loader = ctx.read(NODE_ALIAS)
  if (!loader.includes('NODE_OPTIONS')) {
    ctx.add(id, NODE_ALIAS, null, 'loader 未自注入 NODE_OPTIONS：spawnSync 子进程会解析不了别名')
  }
  if (!loader.includes('contract.json')) {
    ctx.add(id, NODE_ALIAS, null, 'loader 未从 contract.json 读别名：契约漂移时 Node 会失配')
  }

  const pkg = JSON.parse(ctx.read(PACKAGE))
  for (const [name, script] of Object.entries(pkg.scripts ?? {})) {
    if (!/\bnode\b/.test(script)) continue
    if (!script.includes(LOADER_FLAG)) {
      ctx.add(id, PACKAGE, null, `脚本 ${name} 跑 node 但未带 ${LOADER_FLAG}：alias 在该入口不生效`)
    }
  }
}
