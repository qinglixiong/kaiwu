/**
 * 所有 Vite/Rollup 构建配置共享的别名解析（浏览器端与服务端同一份）。
 *
 * 为什么必须有这一份：契约别名在 tsconfig（类型检查）和 node-alias.mjs（运行时）
 * 之外，Rollup 打包服务端时也要认——否则项目源码里的 @kernel/... 在服务端
 * 打包阶段断链，而静态门禁和 tsc 都发现不了。
 *
 * 真相源 = foundation/contract.json。公开名优先于粗前缀，顺序不能反。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const root = path.resolve(HERE, '../..')
export const dir = (p) => path.resolve(root, p.replace(/^\.\//, ''))

const contract = JSON.parse(readFileSync(path.join(root, 'foundation/contract.json'), 'utf8'))

const aliases = {}
for (const [name, target] of Object.entries(contract.publicSurface ?? {})) aliases[name] = dir(target)
for (const [alias, target] of Object.entries(contract.surface ?? {})) aliases[alias] = dir(target)

/** 浏览器端专用：app-model 按剖面指向不同生成物。 */
export function withAppModel(base, appId) {
  const template = contract.dynamicSurface?.['@app-model']
  if (!template) return base
  return { ...base, '@app-model': dir(template.replace('<app>', appId)) }
}

export const alias = aliases
