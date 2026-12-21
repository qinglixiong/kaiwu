#!/usr/bin/env node
/** 停止登记中枢：读 pid 文件并结束进程，再清 pid 文件。 */
import { existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const pidFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../foundation/deploys/full-server/.local/hub.pid')
if (!existsSync(pidFile)) {
  console.log('登记中枢未在运行（无 pid 文件）')
  process.exit(0)
}
const pid = Number(readFileSync(pidFile, 'utf8').trim())
if (!pid) { rmSync(pidFile); process.exit(0) }
try { process.kill(pid); console.log(`✓ 已停止登记中枢（pid ${pid}）`) }
catch { console.log(`pid ${pid} 已不存在，清理 pid 文件`) }
rmSync(pidFile)
