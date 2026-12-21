/**
 * 一键打包（按 deploy.target 分发，按入口循环裁包）：
 *  读 shell.config.ts 的部署目标 → 动态 import deploys/<目标>/build/index.ts 的 BuildPlan
 *  → 对每个入口：生成该入口的页面加载器 → vite build → 产物拷到 output/<入口 id>/。
 *  每个入口的交付包只含该入口挂载的模块（裁包的关键在生成器，不在拷贝）。
 *  build-deploy.mjs 不认识任何具体目标，新增目标 = 加目录 + 改配置。
 */

import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import config from '../../shell.config.ts'

const root = path.resolve(import.meta.dirname, '../..')
process.chdir(root)

const argv = process.argv.slice(2)
const appFilter = argv.includes('--app') ? argv[argv.indexOf('--app') + 1] : undefined
const target = config.deploy.target
const apps = Object.keys(config.apps).filter((id) => !appFilter || id === appFilter)
if (apps.length === 0) {
  console.error(`✗ 没有要打包的入口（--app ${appFilter ?? ''} 不在 shell.config.ts 的 apps 里）`)
  process.exit(1)
}
const devBundle = path.join(root, 'output', 'dev')
const planPath = path.join(root, 'foundation', 'deploys', target, 'build', 'index.ts')
if (!existsSync(planPath)) {
  console.error(`✗ 部署目标 ${target} 没有构建计划：deploys/${target}/build/index.ts`)
  process.exit(1)
}
const { buildPlan } = await import(pathToFileURL(planPath).href)

// 本地私有区：每个部署目标各有自己的口令与压缩包，绝不进版本库。
const secretsDir = path.join(root, 'foundation', 'deploys', target, '.local')
mkdirSync(secretsDir, { recursive: true })
const credPath = path.join(secretsDir, 'credentials.json')
const creds = existsSync(credPath) ? JSON.parse(readFileSync(credPath, 'utf8')) : {}
creds.bootstrap = creds.bootstrap || randomBytes(24).toString('hex')
creds.adminPassword = creds.adminPassword || `Ck-${randomBytes(6).toString('hex')}`
creds.createdAt = creds.createdAt || Date.now()
writeFileSync(credPath, JSON.stringify(creds, null, 2), { mode: 0o600 })

console.log(`→ 部署目标 ${target}：${buildPlan.steps.length} 个构建步骤 × ${apps.length} 个入口`)
for (const appId of apps) {
  const bundleDir = path.join(root, 'output', appId)
  console.log(`\n▶ 入口 ${appId}（${config.apps[appId].title}）`)
  // 一个入口一个格子：先清空再施工（云函数步骤直接写进交付包，浏览器产物随后并入，不覆盖）
  rmSync(bundleDir, { recursive: true, force: true })
  mkdirSync(bundleDir, { recursive: true })
  // 每个入口生成加载器投影；真实裁包由下面的 VITE_HS_APP 在 vite 侧按入口选择生成物完成。
  // build-loaders 只解析 --check，不接受 --app；环境变量才是入口选择的唯一开关。
  execFileSync(process.execPath, [path.join(root, 'foundation', 'tools', 'build-loaders.mjs')], {
    stdio: 'inherit',
    env: { ...process.env, VITE_HS_APP: appId },
  })
  for (const step of buildPlan.steps) {
    console.log(`→ ${step.name}`)
    execFileSync('npx', ['vite', 'build', '--config', step.config], {
      stdio: 'inherit',
      env: { ...process.env, HS_BOOTSTRAP: creds.bootstrap, HS_PROJECT: appId, VITE_HS_APP: appId, ...(step.env ?? {}) },
    })
  }
  // 浏览器产物随包许可清单（分发义务），再并进该入口的交付包
  if (buildPlan.browser) {
    execFileSync(process.execPath, [path.join(root, 'foundation', 'tools', 'build-notices.mjs'), '--out', 'output/dev'], { stdio: 'inherit' })
    // dev 入口的产物目录就是 output/dev 本身（开发产物原位），无需自复制；其余入口并进来。
    if (path.resolve(devBundle) !== path.resolve(bundleDir)) {
      cpSync(devBundle, bundleDir, { recursive: true })
    }
  }

  // zip（可选，拖拽上传用）：一个入口一个压缩包
  const zipPath = path.join(secretsDir, `${appId}-deploy.zip`)
  rmSync(zipPath, { force: true })
  try {
    execFileSync('zip', ['-qr', zipPath, '.'], { cwd: bundleDir, stdio: 'inherit' })
  } catch {
    console.warn(`（zip 打包失败，可忽略；CLI 部署只用 output/${appId}/ 目录）`)
  }
}

// 仓库卫生：把生成物恢复成当前生效入口的版本（门禁 --check 只认它）
execFileSync(process.execPath, [path.join(root, 'foundation', 'tools', 'build-loaders.mjs')], { stdio: 'inherit' })

console.log('\n打包完成：')
for (const appId of apps) {
  console.log(`  入口 ${appId}：output/${appId}/`)
}
console.log(`  压缩包：  ${path.relative(root, secretsDir)}/<入口>-deploy.zip`)
console.log(`  凭据：    ${path.relative(root, secretsDir)}/credentials.json（含部署口令与管理密码，勿外传）`)
