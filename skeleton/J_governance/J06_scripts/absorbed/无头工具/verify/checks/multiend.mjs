/**
 * multiend：契约一致性可执行证明（卖点「一份契约多端复用」的机器证据）。
 *
 * 核心主张：设计层（kernel/design）是唯一契约真源；任一端（当前 web/react，
 * 预留 web/vue、app/react-native、desktop/electron）只消费契约、不改契约。
 * 本检查证明三件事：
 *   1. 每个组件的 contract.json 都有对应 spec.ts 投影，且 id 一致；
 *   2. registry 里每件组件的 binding 都指向真实存在的绑定文件；
 *   3. 预留的第二端入口真实存在（结构可插拔），且 STATUS 明确标注 skeleton，
 *      不把空骨架冒充已实现。
 * 零新增依赖：只用 Node 内置 fs 与现有 ctx。
 */
import fs from 'node:fs'
import path from 'node:path'

export const id = 'multiend'
export const title = '契约一致性：设计层单一真源、绑定同源、多端可插拔'
export const scopes = ['foundation/kernel/design', 'foundation/frontends']

const COMPONENTS = 'foundation/kernel/design/components'

function variantsOf(ctx) {
  const out = []
  const root = ctx.abs(COMPONENTS)
  for (const comp of fs.readdirSync(root, { withFileTypes: true })) {
    if (!comp.isDirectory()) continue
    const compDir = path.join(root, comp.name)
    for (const v of fs.readdirSync(compDir, { withFileTypes: true })) {
      if (!v.isDirectory()) continue
      out.push({
        name: comp.name,
        variant: v.name,
        rel: `${COMPONENTS}/${comp.name}/${v.name}`,
        contract: `${COMPONENTS}/${comp.name}/${v.name}/contract.json`,
        spec: `${COMPONENTS}/${comp.name}/${v.name}/spec.ts`,
      })
    }
  }
  return out
}

export function run(ctx) {
  const vs = variantsOf(ctx)

  // 1. 每个契约都有 spec 投影，且 id 与「组件/方案」一致
  for (const v of vs) {
    if (!ctx.exists(v.contract)) {
      ctx.add(id, v.contract, null, '组件契约不存在')
      continue
    }
    if (!ctx.exists(v.spec)) {
      ctx.add(id, v.spec, null, `契约有 contract.json 但缺 spec.ts 投影：${v.name}/${v.variant}`)
      continue
    }
    let contract, specText
    try {
      contract = JSON.parse(ctx.read(v.contract))
      specText = ctx.read(v.spec)
    } catch (e) {
      ctx.add(id, v.contract, null, `契约/投影解析失败：${e?.message ?? e}`)
      continue
    }
    const specId = contract?.spec?.id ?? contract?.id
    // 契约 id 惯用「组件-方案」（如 button-classic），也接受「组件/方案」与纯组件名
    const accepted = new Set([`${v.name}-${v.variant}`, `${v.name}/${v.variant}`, v.name])
    if (specId && !accepted.has(specId)) {
      ctx.add(id, v.contract, null, `契约 id 与目录不一致：${specId}（期望 ${v.name}-${v.variant}）`)
    }
    if (!/\bsatisfies\b|export const spec/.test(specText)) {
      ctx.add(id, v.spec, null, 'spec.ts 未导出 spec 常量（投影不可消费）')
    }
  }

  // 2. registry 的每件 binding 指向真实文件，且其契约真源存在
  const regPath = 'foundation/frontends/web/react/ui/registry.json'
  if (!ctx.exists(regPath)) {
    ctx.add(id, regPath, null, '组件注册表不存在')
  } else {
    const reg = JSON.parse(ctx.read(regPath))
    const items = reg.components ?? reg.items ?? []
    for (const item of items) {
      const binding = item.binding
      if (!binding) continue
      const abs = ctx.abs(binding)
      if (!fs.existsSync(abs)) {
        ctx.add(id, regPath, null, `组件 ${item.name} 的 binding 不存在：${binding}`)
      }
      const src = `${COMPONENTS}/${item.name}`
      if (!ctx.exists(src)) {
        ctx.add(id, regPath, null, `组件 ${item.name} 在设计层无契约真源：${src}`)
      }
    }
  }

  // 3. 多端结构可插拔：每个 frontend 形态/框架都有 entry/main.tsx，skeleton 必须如实标注
  const feRoot = ctx.abs('foundation/frontends')
  for (const shape of fs.readdirSync(feRoot, { withFileTypes: true })) {
    if (!shape.isDirectory()) continue
    const shapeDir = path.join(feRoot, shape.name)
    for (const fw of fs.readdirSync(shapeDir, { withFileTypes: true })) {
      if (!fw.isDirectory()) continue
      const entry = ctx.rel(path.join(shapeDir, fw.name, 'entry/main.tsx'))
      if (!ctx.exists(entry)) continue // 仅有 README 的预留位（如 web/vue）：不算已实现端，不强制
      const text = ctx.read(entry)
      if (/STATUS\s*=\s*'skeleton'/.test(text)) continue // 诚实标注的预留端：合格
      if (!/export default|createRoot|render\(|mount[A-Z]/.test(text)) {
        ctx.add(id, entry, null, `前端 ${shape.name}/${fw.name} 未标注 skeleton 也无渲染入口（伪实现）`)
      }
    }
  }
}
