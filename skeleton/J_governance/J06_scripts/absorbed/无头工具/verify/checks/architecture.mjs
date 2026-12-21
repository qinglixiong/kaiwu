/**
 * architecture：地基与项目、依赖方向、JSX 作用域、配置切换有效。
 * 这些是编译器抓不到的跨目录约束，保留为日常不变量。
 */
import { AXES, BINDING_RULES, STATIC_DEP_RULES, PROJECT_AGNOSTIC_SCOPES, SOURCE_RE } from '../policy.mjs'
import path from 'node:path'
import fs from 'node:fs'
import { hasSource } from '../lib.mjs'
import config from '../../../../shell.config.ts'
import { validateConfig } from '../../../kernel/compose/config.ts'
import { projectIdsOnDisk } from '../../project-discovery.mjs'

export const id = 'architecture'
export const title = '地基与项目、依赖方向、JSX 作用域、配置有效'
export const scopes = AXES

function axisOf(ctx, file, spec) {
  const resolved = ctx.resolveSpecifier(file, spec)
  const target = resolved ?? spec
  for (const axis of AXES) {
    if (target.startsWith(`${axis}/`)) return axis
  }
  return null
}

export function run(ctx) {
  for (const axis of AXES) {
    if (!ctx.exists(axis) || !ctx.abs(axis) || !hasSource(ctx, axis)) {
      ctx.add(id, null, null, `缺目录或目录内无源码：${axis}/`)
    }
  }

  // JSX 只能住在呈现层或项目内：呈现地基提供积木，页面实现归项目。
  for (const axis of AXES) {
    if (axis === 'foundation/frontends' || axis === 'projects') continue
    for (const file of ctx.walk(axis, /\.tsx$/)) {
      ctx.add(id, ctx.rel(file), null, 'JSX 只能住在 frontends/<形态>/<框架>/ 或 projects/<项目>/')
    }
  }

  // 地基不认识具体项目：内核、呈现、后端、部署的源码里不得出现任何项目 id。
  // 组合根入口（entry）与生成物例外——它们按配置装配，必须知道项目清单。
  // 单测例外：fixture 里的项目名是样例数据不是耦合（换项目名测试照过）；
  // 真正的耦合——import 项目代码——由下方方向禁单对测试照常拦截。
  for (const scope of PROJECT_AGNOSTIC_SCOPES) {
    for (const file of ctx.walk(scope, /\.(ts|tsx|mjs)$/)) {
      const rel = ctx.rel(file)
      if (/\/entry\//.test(rel) || /\.generated\./.test(rel) || /\.test\.tsx?$/.test(rel)) continue
      const text = ctx.read(file)
      const lines = text.split('\n')
      for (const projectId of projectIdsOnDisk(ctx.root)) {
        const hit = new RegExp(`(^|[^\\w-])${projectId}([^\\w-]|$)`)
        lines.forEach((line, index) => {
          if (!hit.test(line)) return
          ctx.add(id, rel, index + 1, `地基不得出现具体项目名 "${projectId}" → ${line.trim().slice(0, 80)}`)
        })
      }
    }
  }

  // 按实际存在的绑定目录展开规则：新增端/框架自动受同等约束。
  const bindingRules = []
  const formsRoot = ctx.abs('foundation/frontends')
  if (fs.existsSync(formsRoot)) {
    for (const form of fs.readdirSync(formsRoot, { withFileTypes: true })) {
      if (!form.isDirectory()) continue
      const formDir = path.join(formsRoot, form.name)
      for (const fw of fs.readdirSync(formDir, { withFileTypes: true })) {
        if (!fw.isDirectory()) continue
        const binding = `foundation/frontends/${form.name}/${fw.name}`
        if (!ctx.exists(`${binding}/ui`)) continue
        for (const rule of BINDING_RULES) {
          bindingRules.push({
            scope: `${binding}/${rule.layer}`,
            banAxes: rule.banAxes,
            banPkgs: rule.banPkgs,
            banPaths: rule.banPaths.map((p) => p.replace('<binding>', binding)),
          })
        }
      }
    }
  }

  // 端间禁 import：一个绑定不得引用另一个绑定的内部文件。
  const bindingOwners = bindingRules.map((r) => r.scope.replace(/\/(ui|shell|modules|demo)\/$/, ''))
  const uniqueOwners = [...new Set(bindingOwners)]

  // 项目允许引用的呈现地基：按当前 frontend 轴展开 <binding> 占位符。
  const bindingRoot = `foundation/frontends/${config.frontend}`

  for (const rule of [...STATIC_DEP_RULES, ...bindingRules]) {
    for (const file of ctx.walk(rule.scope, /\.(ts|tsx)$/)) {
      const rel = ctx.rel(file)
      if ((rule.excludeScopes ?? []).some((prefix) => rel.startsWith(prefix))) continue
      const text = ctx.read(file)
      const allowPaths = (rule.allowPaths ?? []).map((p) => p.replace('<binding>', bindingRoot))
      for (const spec of ctx.importsOf(file)) {
        const axis = axisOf(ctx, file, spec)
        const resolved = ctx.resolveSpecifier(file, spec)
        const isAllowed = Boolean(resolved && allowPaths.some((p) => resolved.startsWith(p)))
        if (axis && rule.banAxes.includes(axis) && !isAllowed) {
          ctx.add(id, rel, null, `${rule.scope} 不得依赖 ${axis}/ → "${spec}"`)
        }
        for (const banned of rule.banPaths ?? []) {
          if (resolved?.startsWith(banned)) {
            ctx.add(id, rel, null, `${rule.scope} 不得依赖 ${banned} → "${spec}"`)
          }
        }
        // 端间隔离：不得 import 其它绑定的内部文件。
        if (resolved && !isAllowed) {
          for (const owner of uniqueOwners) {
            if (owner && !rule.scope.startsWith(owner + '/') && resolved.startsWith(owner + '/')) {
              ctx.add(id, rel, null, `端间禁 import：${rule.scope} 不得依赖 ${owner} → "${spec}"`)
            }
          }
        }
        const isLocal = spec.startsWith('.') || spec.startsWith('@') || spec.startsWith('/')
        const pkg = isLocal ? null : spec
        // 单测贴源码同置：测试文件可用运行时测试设施（node:test / node:assert），
        // 其余包禁单与方向禁单照常生效——测试不是法外之地，只是允许拿测试工具。
        const isTestFile = /\.test\.tsx?$/.test(rel)
        const testRunnerOk = isTestFile && pkg && (pkg === 'node:test' || pkg.startsWith('node:test/') || pkg === 'node:assert' || pkg.startsWith('node:assert/'))
        // 包禁单匹配：精确名（react）、子路径（@scope/pkg）、以及运行时前缀（node: / bun: / deno:）。
        // 前缀条目以冒号结尾，按前缀匹配——否则 node:fs 既不等于 node: 也不以 node:/ 开头，禁单会落空。
        const pkgBanned = (banned) => pkg === banned || pkg.startsWith(`${banned}/`) || (banned.endsWith(':') && pkg.startsWith(banned))
        if (pkg && !testRunnerOk && rule.banPkgs.some(pkgBanned)) {
          ctx.add(id, rel, null, `${rule.scope} 不得引用 "${spec}"`)
        }
      }

      if (rule.banDom) {
        text.split('\n').forEach((line, index) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return
          if (/\bdocument\.|\bwindow\.|\blocalStorage\b|\bsessionStorage\b/.test(line)) {
            ctx.add(id, rel, index + 1, `kernel 摸了 DOM/存储 → ${line.trim()}`)
          }
        })
      }
    }
  }

  // 呈现层不认识部署目标：frontends/** 禁 import deploys/**。
  // 部署差异由组合根在启动时消化，页面/绑定不该知道自己在哪个目标上跑。
  for (const file of ctx.walk('foundation/frontends', /\.(ts|tsx)$/)) {
    for (const spec of ctx.importsOf(file)) {
      if (axisOf(ctx, file, spec) === 'foundation/deploys') {
        ctx.add(id, ctx.rel(file), null, `呈现层不得依赖部署目标 → "${spec}"`)
      }
    }
  }

  // 每个部署目标必须自带构建契约：deploys/<目标>/build/index.ts。
  const deploysDir = ctx.abs('foundation/deploys')
  if (fs.existsSync(deploysDir)) {
    for (const target of fs.readdirSync(deploysDir, { withFileTypes: true })) {
      if (!target.isDirectory()) continue
      const plan = `foundation/deploys/${target.name}/build/index.ts`
      if (!ctx.exists(plan)) {
        ctx.add(id, null, null, `部署目标缺少构建契约：${plan}`)
      }
    }
  }

  // 「地基随项目走」：工作区可能只拉了部分项目。配置结构错误一律报；
  // 但「挂载的项目不存在」这类错误，若当前剖面自己就没拉全（部分开发），
  // 说明是「未拉入」而非配置错误——此时跳过，开发态由 dev 剖面按目录发现照常工作。
  const activeDelivery = config.app !== 'dev' && (config.apps?.[config.app]) ? config.app : null
  const activeMounts = activeDelivery ? (config.apps[activeDelivery].mount ?? []) : []
  const partialWorkspace = activeMounts.some((mount) => !ctx.exists(`projects/${mount.project}/project.ts`))
  for (const message of validateConfig(config, ctx.exists)) {
    if (partialWorkspace && message.startsWith(`入口 ${activeDelivery} 挂载的项目`)) continue
    ctx.add(id, 'shell.config.ts', null, message)
  }
  // 呈现入口存在性由门禁校验（构建期 fs），不放进运行时 validateConfig——
  // 浏览器跑到 main.tsx 时它自己还没注册进货架，运行时校验会假阴性。
  if (!ctx.exists(`foundation/frontends/${config.frontend}/entry/main.tsx`)) {
    ctx.add(id, 'shell.config.ts', null, `呈现入口不存在：frontends/${config.frontend}/entry/main.tsx`)
  }

  checkBundleIsolation(ctx, config)
  checkCompositionRoots(ctx)
}

/**
 * 组合根不点名项目：entry 与云函数组合根只许经 *.generated.ts 生成物认识项目
 * （新装项目 = 改 shell.config.ts + 跑 build-loaders.mjs，地基零改）。
 */
function checkCompositionRoots(ctx) {
  const files = ctx
    .walk('foundation/frontends', /\/entry\/[^/]+\.ts$/)
    .filter((file) => !file.endsWith('.generated.ts'))
    .map((file) => ctx.rel(file))
  const deploysDir = ctx.abs('foundation/deploys')
  if (fs.existsSync(deploysDir)) {
    for (const dir of fs.readdirSync(deploysDir, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue
      const api = `foundation/deploys/${dir.name}/server/api.ts`
      if (ctx.exists(api)) files.push(api)
    }
  }
  for (const file of files) {
    for (const spec of ctx.importsOf(file)) {
      const resolved = ctx.resolveSpecifier(file, spec)
      if (resolved?.startsWith('projects/')) {
        ctx.add(id, file, null, `组合根不得点名项目（走 *.generated.ts 生成物）→ "${spec}"`)
      }
    }
  }
}

/**
 * 产物隔离（按 vite manifest 验真）：每个已构建入口（output/<入口>/.vite/manifest.json）里，
 * 页面 chunk 只能来自该入口挂载的模块；demo 视图只允许被挂载模块引用。
 * 没构建过 = 没有产物，不算违规。
 */
function checkBundleIsolation(ctx, config) {
  for (const [appId, entry] of Object.entries(config.apps ?? {})) {
    const manifestFile = `output/${appId}/.vite/manifest.json`
    if (!ctx.exists(manifestFile)) continue
    let manifest
    try {
      manifest = JSON.parse(ctx.read(manifestFile))
    } catch (error) {
      ctx.add(id, manifestFile, null, `manifest 解析失败：${error.message}`)
      continue
    }

    // 该入口挂载的模块目录：项目 + 分区 + 模块（不写 sections = 全部分区）。
    // 模块 id 可以跨项目重名，所以判定粒度是「项目/分区/模块」整段前缀。
    const mountedModuleDirs = new Set()
    for (const mount of entry.mount ?? []) {
      for (const face of mount.sections ?? ['business', 'manage']) {
        const root = ctx.abs(`projects/${mount.project}/modules/${face}`)
        if (!fs.existsSync(root)) continue
        for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
          if (dir.isDirectory()) mountedModuleDirs.add(`projects/${mount.project}/modules/${face}/${dir.name}`)
        }
      }
    }
    // demo/ 视图归属：只有挂载模块（含 pages/<id>/view.tsx）引用了 demo，才允许 demo chunk 入包
    const demoAllowed = [...mountedModuleDirs].some((dir) =>
      ctx.walk(dir, /\.(ts|tsx)$/).some((file) => ctx.importsOf(ctx.rel(file)).some((spec) => spec.includes('demo/'))),
    )

    for (const key of Object.keys(manifest)) {
      const moduleMatch = /^projects\/([^/]+)\/modules\/([^/]+)\/([^/]+)\//.exec(key)
      if (moduleMatch && !mountedModuleDirs.has(`projects/${moduleMatch[1]}/modules/${moduleMatch[2]}/${moduleMatch[3]}`)) {
        ctx.add(id, manifestFile, null, `入口 ${appId} 的产物夹带未挂载模块的页面 chunk：${key}`)
        continue
      }
      if (key.startsWith('foundation/frontends/web/react/demo/') && !demoAllowed) {
        ctx.add(id, manifestFile, null, `入口 ${appId} 的产物夹带未挂载的 demo 视图：${key}`)
      }
    }
  }
}