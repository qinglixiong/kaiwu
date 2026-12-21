#!/usr/bin/env node
/**
 * build-all.mjs — 一个命令重生成全部 8 份投影（npm run gen 的唯一入口）。
 *
 * 为什么需要：generated 门禁检查 8 份投影新鲜度，但过去 gen 只跑 build-loaders，
 * 其余 5 份要人肉记着跑——改了组件契约后 gen 绿、门禁却红，是典型的"忘了跑某生成"坑。
 * 本脚本按依赖顺序串起全部投影，顺序规则：
 *   build-docs 生成 registry.json，build-assets 读它 → docs 必须在 assets 之前。
 *
 * 用法：node foundation/tools/build-all.mjs [--check]
 *   --check 逐个转发给各投影做只读校验（门禁 generated 内部另有等价实现，此模式供手工核对）。
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const check = process.argv.includes('--check')

// 依赖顺序：docs 先于 assets（registry.json 是 assets 的输入）
const steps = [
  ['build-loaders.mjs', '页面加载器'],
  ['build-project-schema.mjs', '项目数据表与迁移登记'],
  ['build-adapters.mjs', '服务适配器目录'],
  ['build-specs.mjs', '组件长相 spec'],
  ['build-component-api.mjs', '组件属性表'],
  ['build-shell-tokens.mjs', '外壳几何 CSS'],
  ['build-docs.mjs', 'registry / llms'],
  ['build-assets.mjs', '地基目录 catalog'],
]

let failed = false
for (const [script, label] of steps) {
  const args = [path.join(root, 'foundation', 'tools', script)]
  if (check) args.push('--check')
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(`\n✗ build-all：${label}（${script}）失败`)
    failed = true
    break
  }
}
if (failed) process.exit(1)
console.log(check ? '\n✓ build-all：8 份投影均新鲜' : '\n✓ build-all：8 份投影已全部重生成')
