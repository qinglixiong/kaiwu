/**
 * design：令牌三层、原始刻度私有、私有令牌不跨文件、CSS 裸值、静态内联、组件无障碍与标题语义。
 */
import {
  A11Y_PATTERNS,
  BINDING_PAIRS,
  EQUAL_TOKENS,
  LEGACY_TOKEN_RE,
  ORDERED_TOKENS,
  REQUIRED_TOKENS,
  SCALE_FAMILIES,
  SIZE_MEDIA_RE,
  VIEWPORT_UNIT_RE,
} from '../policy.mjs'
import { lineAt } from '../lib.mjs'

export const id = 'design'
export const title = '设计令牌、CSS 值域、静态内联、组件无障碍'
export const scopes = ['foundation/kernel/design', 'projects', 'foundation/frontends']

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '')

function collectTokens(ctx) {
  const tokenFiles = [
    ...ctx.walk('foundation/kernel/design/tokens', /\.css$/),
    ...ctx.walk('foundation/kernel/design/themes', /\.css$/),
    ...ctx.walk('foundation/kernel/design/components', /\.css$/),
  ]
  const consumerFiles = [
    ...ctx.walk('foundation/kernel/design/components', /\.(css|tsx?|json)$/),
    ...ctx.walk('projects', /\.(css|tsx?|json)$/),
    ...ctx.walk('foundation/frontends', /\.(css|tsx?|json)$/),
  ]
  const defs = new Map()
  for (const file of tokenFiles) {
    const text = ctx.read(file)
    for (const match of text.matchAll(/(--hs-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      const name = match[1]
      if (!defs.has(name)) defs.set(name, [])
      defs.get(name).push({ file: ctx.rel(file), line: lineAt(text, match.index), value: match[2].trim() })
    }
  }
  return { tokenFiles, consumerFiles, defs }
}

function resolveToken(defs, name, seen = new Set()) {
  if (seen.has(name)) return null
  const list = defs.get(name)
  if (!list?.length) return null
  seen.add(name)
  const raw = list[0].value
  const match = raw.match(/^var\((--hs-[a-z0-9-]+)\)$/)
  if (match) return resolveToken(defs, match[1], seen)
  return raw
}

function tokenNumber(defs, name) {
  const value = resolveToken(defs, name)
  if (value == null) return null
  const match = value.match(/^(-?\d+(?:\.\d+)?)(px|ms)?$/)
  return match ? Number(match[1]) : null
}

export function run(ctx) {
  const { tokenFiles, consumerFiles, defs } = collectTokens(ctx)

  for (const name of defs.keys()) {
    if (LEGACY_TOKEN_RE.test(name)) ctx.add(id, null, null, `旧名仍在定义：${name}`)
  }

  for (const family of SCALE_FAMILIES) {
    const steps = [...defs.keys()].filter((name) => new RegExp(`^--hs-p-${family}-[0-9-]+$`).test(name))
    const byValue = new Map()
    for (const name of steps) {
      const value = resolveToken(defs, name)
      if (value == null) continue
      if (!byValue.has(value)) byValue.set(value, [])
      byValue.get(value).push(name)
    }
    for (const [value, names] of byValue) {
      if (names.length > 1) ctx.add(id, null, null, `scale ${family} 档位重复：${names.join(', ')} 都解析为 ${value}`)
    }
  }

  const increasing = (label, names) => {
    const values = names.map((name) => tokenNumber(defs, name))
    if (values.some((value) => value == null)) {
      ctx.add(id, null, null, `${label} 有未定义或非数字档位：${names.map((name, index) => `${name}=${values[index] ?? '?'}`).join(', ')}`)
      return
    }
    for (let index = 1; index < values.length; index++) {
      if (!(values[index] > values[index - 1])) {
        ctx.add(id, null, null, `${label} 顺序错误：${names[index - 1]}=${values[index - 1]} 不小于 ${names[index]}=${values[index]}`)
      }
    }
  }
  for (const group of ORDERED_TOKENS) increasing(group.label, group.names)

  // 单一几何不变量：同组内所有档位必须解析为同一个值（防止尺寸/字号档位重新分裂）
  const allEqual = (label, names) => {
    const values = names.map((name) => resolveToken(defs, name))
    if (values.some((value) => value == null)) {
      ctx.add(id, null, null, `${label} 有未定义档位：${names.map((name, index) => `${name}=${values[index] ?? '?'}`).join(', ')}`)
      return
    }
    if (values.some((value) => value !== values[0])) {
      ctx.add(id, null, null, `${label} 档位不一致：${names.map((name, index) => `${name}=${values[index]}`).join(', ')}`)
    }
  }
  for (const group of EQUAL_TOKENS) allEqual(group.label, group.names)

  const same = (a, b) => {
    const va = resolveToken(defs, a)
    const vb = resolveToken(defs, b)
    if (va == null || vb == null || va !== vb) ctx.add(id, null, null, `组件绑定不一致：${a}=${va ?? '?'}，${b}=${vb ?? '?'}`)
  }
  for (const [a, b] of BINDING_PAIRS) same(a, b)

  for (const file of [...tokenFiles, ...consumerFiles]) {
    const rel = ctx.rel(file)
    ctx.lines(file).forEach((line, index) => {
      for (const match of line.matchAll(/var\((--hs-[a-z0-9-]+)/g)) {
        const name = match[1]
        if (name === '--hs-icon-') continue
        if (LEGACY_TOKEN_RE.test(name)) ctx.add(id, rel, index + 1, `旧名仍被引用：${name}`)
        if (!defs.has(name)) ctx.add(id, rel, index + 1, `未定义令牌：${name}`)
      }
    })
  }

  for (const file of consumerFiles) {
    const rel = ctx.rel(file)
    ctx.lines(file).forEach((line, index) => {
      if (/var\(--hs-p-/.test(line)) ctx.add(id, rel, index + 1, '原始刻度越权：直接使用了 --hs-p-*')
    })
  }

  for (const name of REQUIRED_TOKENS) {
    if (!defs.has(name)) ctx.add(id, null, null, `缺少必备角色：${name}`)
  }

  // 私有令牌不跨文件
  const scopeFiles = [
    ...ctx.walk('foundation/kernel/design', /\.css$/),
    ...ctx.walk('projects', /\.(css|ts|tsx)$/),
    ...ctx.walk('foundation/frontends', /\.(css|ts|tsx)$/),
  ]
  const axisTokens = new Set()
  const owners = new Map()
  for (const file of scopeFiles) {
    if (!file.endsWith('.css')) continue
    const rel = ctx.rel(file)
    const text = stripComments(ctx.read(file))
    for (const match of text.matchAll(/(--hs-[a-z0-9-]+)\s*:/g)) {
      const name = match[1]
      if (rel.startsWith('foundation/kernel/design/tokens/')) axisTokens.add(name)
      else if (!owners.has(name)) owners.set(name, rel.startsWith('foundation/kernel/design/components/') ? rel.split('/').slice(0, -2).join('/') : rel)
    }
  }
  for (const file of scopeFiles) {
    const rel = ctx.rel(file)
    const text = stripComments(ctx.read(file))
    for (const match of text.matchAll(/var\(\s*(--hs-[a-z0-9-]+)/g)) {
      const name = match[1]
      if (axisTokens.has(name)) continue
      const owner = owners.get(name)
      const fileOwner = rel.startsWith('foundation/kernel/design/components/') ? rel.split('/').slice(0, -2).join('/') : rel
      if (owner && owner !== fileOwner) ctx.add(id, rel, null, `借用组件私有令牌 ${name}（定义在 ${owner}）`)
    }
  }

  // 手写 CSS 裸值
  for (const dir of ['foundation/kernel/design/components', 'projects', 'foundation/frontends']) {
    for (const file of ctx.walk(dir, /\.css$/)) {
      if (file.endsWith('spec.generated.css')) continue
      const rel = ctx.rel(file)
      stripComments(ctx.read(file)).split('\n').forEach((line, index) => {
        if (SIZE_MEDIA_RE.test(line)) ctx.add(id, rel, index + 1, `尺寸类媒体查询（禁止随视口变化）→ ${line.trim()}`)
        if (VIEWPORT_UNIT_RE.test(line)) ctx.add(id, rel, index + 1, `视口单位（禁止随视口变化）→ ${line.trim()}`)
        if (line.includes('@media')) return
        if (/#[0-9a-fA-F]{3,8}\b/.test(line)) ctx.add(id, rel, index + 1, `裸色 → ${line.trim()}`)
        if (/\b(?:rgb|hsl)a?\(/.test(line)) ctx.add(id, rel, index + 1, `裸色函数 → ${line.trim()}`)
        if (/\b\d+px\b/.test(line)) ctx.add(id, rel, index + 1, `裸像素 → ${line.trim()}`)
        if (/z-index:\s*-?\d+/.test(line)) ctx.add(id, rel, index + 1, `裸 z-index → ${line.trim()}`)
        if (/\b\d+ms\b|\b0?\.\d+s\b|\b\d+(?:\.\d+)?s\b/.test(line)) ctx.add(id, rel, index + 1, `裸时长 → ${line.trim()}`)
        // 字重走令牌；Text 组件的 [data-weight='400'] 选择器是 API，保留数字
        if (/font-weight:\s*[0-9]{3}\b/.test(line) && !/data-weight=/.test(line)) ctx.add(id, rel, index + 1, `裸字重 → ${line.trim()}`)
      })
    }
  }

  // 静态内联样式
  let exceptions = []
  if (ctx.exists('foundation/tools/style-exceptions.json')) {
    exceptions = JSON.parse(ctx.read('foundation/tools/style-exceptions.json')).exceptions ?? []
  }
  const allowed = new Map(exceptions.map((entry) => [entry.file, new Set(entry.allow ?? [])]))
  for (const dir of ['projects', 'foundation/frontends']) {
    for (const file of ctx.walk(dir, /\.tsx$/)) {
      const rel = ctx.rel(file)
      ctx.lines(file).forEach((line, index) => {
        const isStyleTag = /<style[\s>]/.test(line)
        const isStyleAttr = /\bstyle\s*=/.test(line)
        if (!isStyleTag && !isStyleAttr) return
        const vars = allowed.get(rel)
        const names = [...line.matchAll(/--hs-[a-z0-9-]+/g)].map((match) => match[0])
        const onlyAllowedVars = Boolean(vars) && names.length > 0 && names.every((name) => vars.has(name))
        const symbolic = Boolean(vars) && /style=\{[a-zA-Z_$][\w$]*\}/.test(line)
        if (!isStyleTag && (onlyAllowedVars || symbolic)) return
        ctx.add(id, rel, index + 1, isStyleTag ? '未登记的 <style> 块' : '未登记的静态内联样式')
      })
    }
  }

  // 组件不手写键盘/焦点
  for (const file of ctx.walk('foundation/frontends/web/react/ui/components', /\.tsx$/)) {
    const rel = ctx.rel(file)
    ctx.lines(file).forEach((line, index) => {
      for (const pattern of A11Y_PATTERNS) {
        if (pattern.test(line)) ctx.add(id, rel, index + 1, `组件内联手写键盘/焦点 → ${line.trim()}`)
      }
    })
  }

  // 标题走原生层级
  for (const dir of ['projects', 'foundation/frontends']) {
    for (const file of ctx.walk(dir, /\.tsx$/)) {
      const rel = ctx.rel(file)
      ctx.lines(file).forEach((line, index) => {
        if (/<Text[^>]*className=[^>]*hs-heading-/.test(line)) ctx.add(id, rel, index + 1, 'Text 当标题用，内联字号会压死标题类')
      })
    }
  }

  // 反馈主线的两条结构性断言（退役条件：反馈体系改用其它宿主/入口时删对应断言）
  // 1) 业务代码禁原生确认弹窗：外观/焦点/动效/无障碍无法统一，且绕过 confirm 服务。
  //    注释行放行（说明文档会提到 window.confirm），只拦真实调用。
  for (const dir of ['projects', 'foundation/frontends']) {
    for (const file of ctx.walk(dir, /\.(tsx?|jsx?)$/)) {
      if (file.includes('.test.')) continue
      const rel = ctx.rel(file)
      ctx.lines(file).forEach((line, index) => {
        const trimmed = line.trim()
        if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) return
        if (/\bwindow\.(confirm|alert|prompt)\s*\(/.test(line)) {
          ctx.add(id, rel, index + 1, '原生弹窗 → 改用 ui/hooks/useConfirm.tsx 的 confirm()')
        }
      })
    }
  }

  // 2) 反馈宿主必须在应用根各挂一次：漏挂则 confirm/toast 调用静默失效。
  //    宿主集中懒加载以守住首屏预算；mount 引用 FeedbackHosts，FeedbackHosts 内挂两个视口。
  const hostsFile = 'foundation/frontends/web/react/ui/hooks/FeedbackHosts.tsx'
  const mountFile = 'foundation/frontends/web/react/shell/mount.tsx'
  if (ctx.exists(hostsFile)) {
    const hostsText = ctx.read(hostsFile)
    if (!/<ConfirmHost\b/.test(hostsText)) ctx.add(id, hostsFile, null, '反馈宿主缺 <ConfirmHost />：命令式确认无处显示')
    if (!/<ToastViewport\b/.test(hostsText)) ctx.add(id, hostsFile, null, '反馈宿主缺 <ToastViewport />：toast 调用无处显示')
  } else {
    ctx.add(id, null, null, '缺反馈宿主文件：FeedbackHosts.tsx')
  }
  if (ctx.exists(mountFile) && !/FeedbackHosts/.test(ctx.read(mountFile))) {
    ctx.add(id, mountFile, null, '应用根未挂载 FeedbackHosts：反馈体系断链')
  }
}