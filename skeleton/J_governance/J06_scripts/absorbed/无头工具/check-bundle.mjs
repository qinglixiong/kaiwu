#!/usr/bin/env node
/**
 * check-bundle.mjs — 交付包离线自检（"干净机器能跑"的等价机器证据）。
 *
 * 不触网、不需要目标机器：验证构建产物结构自洽——
 *   1. 每个 app 入口有 index.html，且其引用的 assets 文件都在包内（无漏拷）；
 *   2. 每个包有 THIRD-PARTY-NOTICES.txt（分发义务）且非空；
 *   3. 服务端目标有 deploy-server/server.js（full-server/edge/hotbox；static 不需要）；
 *   4. 交付归档 .local/<app>-deploy.zip 存在（build-deploy 的产物）。
 * 运行：先 npm run build && node foundation/tools/build-deploy.mjs，再 node foundation/tools/check-bundle.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import config from '../../shell.config.ts'

const root = path.resolve(import.meta.dirname, '../..')
const exists = (p) => fs.existsSync(path.join(root, p))
const appIds = Object.keys(config.apps)
const needsServer = config.deploy.target !== 'static'
let failures = 0
const check = (label, ok, detail) => {
  if (ok) console.log(`✓ ${label}`)
  else { failures++; console.error(`✗ ${label}${detail ? `：${detail}` : ''}`) }
}

console.log(`→ 交付自检：目标 ${config.deploy.target}，入口 ${appIds.join(' · ')}`)

for (const appId of appIds) {
  const dir = `output/${appId}`
  const htmlFile = path.join(root, dir, 'index.html')
  if (!exists(`${dir}/index.html`)) { check(`${appId} 首页产物`, false, '缺 index.html'); continue }
  const html = fs.readFileSync(htmlFile, 'utf8')
  check(`${appId} 首页挂载点`, /id=["']root["']/.test(html))

  // HTML 里引用的本地 js/css 必须都在包内
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1].replace(/^\//, ''))
  const missing = refs.filter((r) => !exists(path.join(dir, r)))
  check(`${appId} 资源引用齐全（${refs.length} 项）`, missing.length === 0, missing.join(', '))

  const notices = path.join(root, dir, 'THIRD-PARTY-NOTICES.txt')
  check(`${appId} 许可清单`, exists(`${dir}/THIRD-PARTY-NOTICES.txt`) && fs.statSync(notices).size > 0)

  const zip = `foundation/deploys/${config.deploy.target}/.local/${appId}-deploy.zip`
  check(`${appId} 交付归档`, exists(zip))
}

if (needsServer) {
  const server = 'foundation/deploy-server/server.js'
  check(`服务端 bundle（${config.deploy.target}）`, exists(server))
}

if (failures) {
  console.error(`\n✗ 交付自检失败：${failures} 项（先跑 npm run build 与 node foundation/tools/build-deploy.mjs）`)
  process.exit(1)
}
console.log(`\n✓ 交付自检通过：${appIds.length} 个入口结构自洽，产物齐全`)
