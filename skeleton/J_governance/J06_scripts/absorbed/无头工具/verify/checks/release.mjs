/**
 * release：许可白名单。只在交付档运行，日常不跑。
 */
import { collectInstalled, isAllowed } from '../../licenses.mjs'

export const id = 'release'
export const title = '许可白名单与分发义务'
export const scopes = ['foundation/tools']

export function run(ctx) {
  if (!ctx.exists('node_modules')) {
    ctx.warn(id, null, null, '未安装 node_modules，跳过许可检查')
    return
  }
  const packages = collectInstalled(ctx.root)
  if (packages.length === 0) {
    ctx.add(id, null, null, '未找到 node_modules/.pnpm，先安装依赖（不伪造绿灯）')
    return
  }
  const bad = packages.filter((pkg) => !isAllowed(pkg.license))
  for (const pkg of bad) {
    ctx.add(id, null, null, `${pkg.name}@${pkg.version} → ${pkg.license}${pkg.repo ? `（${pkg.repo}）` : ''}`)
  }
}