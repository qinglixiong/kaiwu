#!/usr/bin/env node
/**
 * 回滚到上一版构建：把 output/.previous-<app> 还原成 output/<app>。
 * 只回滚"包"，不代跑部署：还原后仍由 deploy.mjs 上传，保持发布动作单一入口。
 */

import { cpSync, existsSync, rmSync } from 'node:fs'
import path from 'node:path'
import config from '../../shell.config.ts'

const root = path.resolve(import.meta.dirname, '../..')
const app = config.app ?? 'cockpit'
const dist = path.join(root, 'output', app)
const prev = path.join(root, 'output', `.previous-${app}`)

if (!existsSync(prev)) {
  console.error(`没有可回滚的上一版：output/.previous-${app} 不存在（先成功部署一次才会生成）`)
  process.exit(1)
}
rmSync(dist, { recursive: true, force: true })
cpSync(prev, dist, { recursive: true })
console.log(`✓ 已把 output/${app} 还原为上一版；执行 npm run deploy 上传即完成回滚。`)