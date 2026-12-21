#!/usr/bin/env node
/**
 * accept.mjs — 唯一验收命令：门禁 + 测试 + 类型 + 构建 + 部署打包与本地模拟。
 * 纯 Node，无第三方依赖；部署模拟全程本地，不触网。
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import config from '../../shell.config.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const steps = [
  { label: '门禁', cmd: process.execPath, args: ['verify.mjs'] },
  { label: '规则自测', cmd: process.execPath, args: ['foundation/tools/verify/selftest.mjs'] },
  { label: '测试', cmd: process.execPath, args: ['--test'] },
  { label: '类型', cmd: 'npx', args: ['tsc', '--noEmit'] },
  { label: '构建', cmd: 'npm', args: ['run', 'build'] },
  { label: '部署打包', cmd: process.execPath, args: ['foundation/tools/build-deploy.mjs'] },
]
// 部署模拟按目标分发：目前只有 hotbox 有本地云函数模拟；其它目标只验证构建产物存在。
if (config.deploy.target === 'hotbox') {
  steps.push({ label: '部署模拟', cmd: process.execPath, args: ['foundation/tools/hotbox-sim.mjs'] })
}

let failed = false
for (const step of steps) {
  console.log(`\n▶ ${step.label}：${[step.cmd, ...step.args].join(' ')}`)
  const result = spawnSync(step.cmd, step.args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(`\n✗ accept 失败：${step.label}`)
    failed = true
    break
  }
}

if (failed) process.exit(1)
console.log('\n✓ accept 通过：门禁 / 测试 / 类型 / 构建 / 部署模拟全绿')