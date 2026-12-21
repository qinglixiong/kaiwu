/**
 * web 形态开发配置：只描述前端开发服务自己（端口、启动方式、进程识别）。
 * 前端端口统一来自 shell.config.ts 的 dev 轴（resolveDevPlan），不另立“浏览器面”常量。
 * 一体化形态不使用这个 Vite 独立服务（由 full-server 开发服务内嵌源码服务）；这里用于前后端分离形态。
 */

import path from 'node:path'
import { spawn } from 'node:child_process'
import type { DevConfig } from '../../kernel/compose/dev.ts'
import { resolveDevPlan } from '../../kernel/compose/dev.ts'
import config from '../../../shell.config.ts'

const PLAN = resolveDevPlan(config.dev)
const PORT = PLAN.entryPort

export const devConfig: DevConfig = {
  port: PORT,
  scanPorts: Array.from({ length: 8 }, (_, index) => PORT + index),
  processMatch: 'vite',
  start(root: string) {
    const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
    return spawn(process.execPath, [viteBin, '--config', 'foundation/deploys/static/build/vite.config.ts'], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, FORCE_COLOR: '1', VITE_HS_APP: process.env.VITE_HS_APP ?? 'dev' },
    })
  },
  services(root: string) {
    const launcher = path.join(root, 'foundation', 'tools', 'start-project-services.mjs')
    return [spawn(process.execPath, [launcher], { cwd: root, stdio: 'inherit' })]
  },
}