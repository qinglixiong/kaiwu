#!/usr/bin/env node
/**
 * build-adapters.mjs — 扫描地基里各能力下的适配器声明，汇总成服务适配器目录（生成投影）。
 * 约定：foundation/backends/<能力>/<适配器key>/adapter.ts 导出 `adapterSpec: ServiceAdapterSpec`。
 * 代码即目录：加适配器 = 加一个 adapter.ts；删适配器 = 删目录；本生成物过期由 verify 门禁判红。
 * 用法：node foundation/tools/build-adapters.mjs [--check]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const check = process.argv.includes('--check')
const backends = path.join(root, 'foundation/backends')
const outFile = path.join(backends, 'adapters.generated.ts')

const CAPABILITIES = ['mail', 'sms', 'database', 'storage', 'deploy']
const found = []
const errors = []
for (const cap of CAPABILITIES) {
  const capDir = path.join(backends, cap)
  if (!fs.existsSync(capDir)) continue
  for (const key of fs.readdirSync(capDir).sort()) {
    const file = path.join(capDir, key, 'adapter.ts')
    if (!fs.existsSync(file)) continue
    found.push({ cap, key, file })
  }
}

const specs = []
for (const item of found) {
  let mod
  try {
    mod = await import(`${pathToFileURL(item.file).href}?t=${Date.now()}`)
  } catch (e) {
    errors.push(`${item.cap}/${item.key}/adapter.ts 无法加载：${e instanceof Error ? e.message : String(e)}`)
    continue
  }
  const spec = mod.adapterSpec
  if (!spec || typeof spec !== 'object') { errors.push(`${item.cap}/${item.key}/adapter.ts 缺少导出 adapterSpec`); continue }
  if (spec.capability !== item.cap) errors.push(`${item.cap}/${item.key}/adapter.ts 的能力应声明为 '${item.cap}'（实际 '${spec.capability}'）`)
  if (spec.key !== item.key) errors.push(`${item.cap}/${item.key}/adapter.ts 的 key 应与目录名一致 '${item.key}'（实际 '${spec.key}'）`)
  if (typeof spec.create !== 'function') errors.push(`${item.cap}/${item.key}/adapter.ts 的 adapterSpec.create 应为函数`)
  if (!Array.isArray(spec.fields) || spec.fields.length === 0) errors.push(`${item.cap}/${item.key}/adapter.ts 的 adapterSpec.fields 不能为空`)
  specs.push({ ...item, spec })
}
if (errors.length) {
  console.error(`✗ build-adapters 校验失败：\n  - ${errors.join('\n  - ')}`)
  process.exit(1)
}

const descriptors = specs.map(({ spec }) => ({
  capability: spec.capability,
  key: spec.key,
  name: spec.name,
  description: spec.description ?? '',
  fields: spec.fields,
}))
const imports = specs.map(({ cap, key }, i) => `import { adapterSpec as s${i} } from './${cap}/${key}/adapter.ts'`).join('\n')
const entries = specs.map(({ spec }, i) => `  ${JSON.stringify(spec.key)}: s${i},`).join('\n')
const content = `// 自动生成，勿手改：node foundation/tools/build-adapters.mjs（verify generated 门禁检查新鲜度）
import type { AdapterCatalog, AdapterDescriptor, ServiceAdapterSpec, ServiceCapability } from '../kernel/ports/service-adapter.ts'
${imports}

/** 适配器实现表：key → 声明与构造器（服务实例按 key 找它构造出可用对象） */
export const ADAPTER_SPECS: Record<string, ServiceAdapterSpec> = {
${entries}
}

/** 适配器目录描述（界面表单与接口用，不含函数） */
export const ADAPTER_DESCRIPTORS: AdapterDescriptor[] = ${JSON.stringify(descriptors, null, 2)}

/** 适配器目录（实现 AdapterCatalog 端口，由组合根注入项目） */
export const adapterCatalog: AdapterCatalog = {
  descriptors: () => ADAPTER_DESCRIPTORS,
  has: (key) => Object.prototype.hasOwnProperty.call(ADAPTER_SPECS, key),
  capabilityOf: (key) => ADAPTER_SPECS[key]?.capability,
  create: (key, config) => {
    const spec = ADAPTER_SPECS[key]
    if (!spec) throw new Error(\`未知适配器：\${key}\`)
    return spec.create(config)
  },
}
`

if (check) {
  const current = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : ''
  if (current !== content) {
    console.error('✗ adapters.generated.ts 过期（请运行 node foundation/tools/build-adapters.mjs）')
    process.exit(1)
  }
  console.log(`✓ build-adapters：目录新鲜（${specs.length} 个适配器）`)
} else {
  const current = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : ''
  // 内容未变不重写：避免触发 dev 后端监听重启与 Vite 依赖重新优化。
  if (current !== content) fs.writeFileSync(outFile, content)
  console.log(`✓ build-adapters：已生成 ${specs.length} 个适配器目录`)
}
