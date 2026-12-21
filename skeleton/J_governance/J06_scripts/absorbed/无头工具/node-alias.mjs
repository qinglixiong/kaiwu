/**
 * node-alias.mjs — Node 运行时的契约别名解析（唯一一份，供 --import 预加载）。
 *
 * 为什么需要：TS 用 tsconfig.paths、浏览器用 vite.alias、Node 原生不认 @kernel 等别名。
 * 被 Node 直接 import 的项目文件（service.ts 等含运行时值导入）需要这一层。
 *
 * 真相源：foundation/contract.json 的 surface + publicSurface。别名从契约读，不硬编码——
 * 契约加一个别名或挪一个物理位置，Node 自动认，不需要改本文件。
 *
 * publicSurface 的键是逻辑名、值是物理位置，必须优先于粗前缀匹配，
 * 否则 "@kernel/domain/module.ts" 会被粗 "@kernel" 按老路径拼出来，白名单就失效。
 *
 * 用法：node --import ./foundation/tools/node-alias.mjs <script>
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { register } from 'node:module'

const CONTRACT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../contract.json')

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@')) {
    const contract = JSON.parse(fs.readFileSync(CONTRACT, 'utf8'))
    const root = path.resolve(path.dirname(CONTRACT), '..')
    const exact = contract.publicSurface?.[specifier]
    if (exact) return nextResolve(pathToFileURL(path.resolve(root, exact)).href, context)
    for (const [alias, target] of Object.entries(contract.surface ?? {})) {
      if (specifier === alias || specifier.startsWith(`${alias}/`)) {
        const rest = specifier.slice(alias.length).replace(/^\//, '')
        const rel = rest ? `${target}/${rest}` : target
        return nextResolve(pathToFileURL(path.resolve(root, rel)).href, context)
      }
    }
  }
  return nextResolve(specifier, context)
}

register(pathToFileURL(fileURLToPath(import.meta.url)).href)

// 关键：--import 只作用于当前进程，spawnSync 起的 node 子进程不继承。
// 把 loader 注入 NODE_OPTIONS，让所有子进程也自动带上——一次注册，整条进程树生效。
const FLAG = `--import ${JSON.stringify(fileURLToPath(import.meta.url))}`
const current = process.env.NODE_OPTIONS ?? ''
if (!current.includes('node-alias.mjs')) {
  process.env.NODE_OPTIONS = current ? `${current} ${FLAG}` : FLAG
}
